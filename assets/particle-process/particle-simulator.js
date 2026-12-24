import {DEFAULTS,simulateScenario,sampleAt,simulationCsv} from './particle-model.mjs?v=langmuir-1';

const SVG_NS='http://www.w3.org/2000/svg';
const clamp=(value,low,high)=>Math.max(low,Math.min(high,value));
const fraction=value=>value-Math.floor(value);
const decimal=(value,digits=1)=>Number(value).toFixed(digits);
function svgNode(tag,attrs={},text){
  const node=document.createElementNS(SVG_NS,tag);
  for(const [key,value] of Object.entries(attrs))node.setAttribute(key,String(value));
  if(text!==undefined)node.textContent=text;
  return node;
}
function niceCeiling(value){
  if(!Number.isFinite(value)||value<=0)return 1;
  const scale=10**Math.floor(Math.log10(value)),normalized=value/scale;
  return (normalized<=1?1:normalized<=2?2:normalized<=5?5:10)*scale;
}
function pointOnRoute(points,progress){
  const lengths=points.slice(1).map((point,i)=>Math.hypot(point[0]-points[i][0],point[1]-points[i][1]));
  let distance=clamp(progress,0,1)*lengths.reduce((a,b)=>a+b,0);
  for(let i=0;i<lengths.length;i++){
    if(distance<=lengths[i]||i===lengths.length-1){const part=lengths[i]?distance/lengths[i]:0;return [points[i][0]+(points[i+1][0]-points[i][0])*part,points[i][1]+(points[i+1][1]-points[i][1])*part];}
    distance-=lengths[i];
  }
  return points.at(-1);
}

export function mountParticleSimulator(app){
  const find=id=>app.querySelector('#'+id);
  const controls={dose:find('pp-dose'),pulse:find('pp-pulse'),tau:find('pp-tau'),delay:find('pp-delay'),response:find('pp-response'),langmuir:find('pp-langmuir'),blank:find('pp-blank')};
  const play= find('pp-play'),pauseButton=find('pp-pause'),reset=find('pp-reset'),timeSlider=find('pp-time'),status=find('pp-status');
  const csvButton=find('pp-download-csv'),downloadLink=find('pp-download-link');
  const reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)');
  let scenario=simulateScenario(DEFAULTS),currentTime=0,playing=false,frameId=0,lastFrame=null;
  let savedDose=Number(controls.dose.value),csvUrl=null,csvTimer=null,renderFrame=0;
  const charts=[];

  function report(message,error=false){status.textContent=message;status.classList.toggle('pp-error',error);}
  function setButtons(){play.disabled=playing;pauseButton.disabled=!playing;reset.disabled=false;app.dataset.playing=String(playing);}
  function stop(announce=false){
    playing=false;if(frameId)cancelAnimationFrame(frameId);frameId=0;lastFrame=null;setButtons();
    if(announce)report(`${decimal(currentTime)}초에서 일시정지했습니다.`);
  }
  function clearDownload(){
    if(csvTimer!==null)clearTimeout(csvTimer);
    if(csvUrl!==null)URL.revokeObjectURL(csvUrl);
    csvTimer=null;csvUrl=null;downloadLink.hidden=true;downloadLink.removeAttribute('href');downloadLink.removeAttribute('download');
  }
  function labelControls(){
    find('pp-dose-output').textContent=decimal(scenario.params.dose);
    find('pp-pulse-output').textContent=decimal(scenario.params.pulse,0)+' s';
    find('pp-tau-output').textContent=decimal(scenario.params.tau)+' s';
    find('pp-delay-output').textContent=decimal(scenario.params.delay)+' s';
    for(const button of app.querySelectorAll('[data-pp-dose]')){
      button.setAttribute('aria-pressed',String(!controls.blank.checked&&Math.abs(Number(button.dataset.ppDose)-scenario.params.dose)<.001));
      button.disabled=controls.blank.checked;
    }
    controls.dose.disabled=controls.blank.checked;
    const {injectionStart,pulse,delay}=scenario.params;
    find('pp-window-note').textContent=controls.blank.checked
      ?`대조 조작 명령 ${decimal(injectionStart)}–${decimal(injectionStart+pulse)} s · 비교 시간창 ${decimal(injectionStart+delay)}–${decimal(injectionStart+delay+pulse)} s`
      :`주입 명령 ${decimal(injectionStart)}–${decimal(injectionStart+pulse)} s · 챔버 도달 가정 ${decimal(injectionStart+delay)}–${decimal(injectionStart+delay+pulse)} s`;
    app.dataset.dose=String(scenario.params.dose);
  }

  function createChart(svg,kind){
    const width=Math.max(250,Math.round(svg.getBoundingClientRect().width)),height=Math.max(220,Math.round(svg.getBoundingClientRect().height));
    const left=48,right=width-15,top=18,bottom=height-39,small=width<410;
    const relative=kind!=='probe';
    const min=relative?.70:0,max=relative?1.30:niceCeiling(Math.max(scenario.summary.finalProbeAccum*1.1,.1));
    const x=value=>left+value/scenario.params.totalTime*(right-left),y=value=>bottom-(value-min)/(max-min)*(bottom-top);
    svg.setAttribute('viewBox',`0 0 ${width} ${height}`);svg.replaceChildren();
    svg.append(svgNode('title',{},svg.getAttribute('aria-label')));
    const start=scenario.params.injectionStart+scenario.params.delay,end=Math.min(scenario.params.totalTime,start+scenario.params.pulse);
    svg.append(svgNode('rect',{x:x(start),y:top,width:Math.max(0,x(end)-x(start)),height:bottom-top,fill:'#eaf1e6'}));
    const ticks=relative?[.70,.85,1,1.15,1.30]:Array.from({length:5},(_,i)=>max*i/4);
    for(const tick of ticks){
      svg.append(svgNode('line',{x1:left,x2:right,y1:y(tick),y2:y(tick),stroke:'#e0e7df','stroke-width':1}),svgNode('text',{x:left-8,y:y(tick)+4,'text-anchor':'end'},relative?decimal(tick,2):decimal(tick,max<1?2:1)));
    }
    const interval=small?20:10;
    for(let t=0;t<=scenario.params.totalTime;t+=interval){
      svg.append(svgNode('line',{x1:x(t),x2:x(t),y1:bottom,y2:bottom+5,stroke:'#aebdb0'}),svgNode('text',{x:x(t),y:bottom+21,'text-anchor':'middle'},String(t)));
    }
    svg.append(svgNode('line',{x1:left,x2:right,y1:bottom,y2:bottom,stroke:'#aebdb0'}),svgNode('text',{x:right,y:height-2,'text-anchor':'end',class:'pp-axis-label'},'시간 (s)'));
    if(relative)svg.append(svgNode('line',{x1:left,x2:right,y1:y(1),y2:y(1),stroke:'#a3b3a2','stroke-width':1.2,'stroke-dasharray':'5 4'}));
    const channels={
      oes:[{field:'oes750',color:'#356e97'},{field:'oes811',color:'#886093'}],
      probe:[{field:'probeAccum',color:'#9b7048'}],
      langmuir:[{field:'neRatio',color:'#007566'},{field:'teRatio',color:'#ae4a48',dash:'7 5'}],
    }[kind];
    const markers=[];
    for(const channel of channels){
      const points=scenario.samples.map(sample=>[x(sample.t),y(sample[channel.field])]);
      const path=points.map((point,i)=>(i?'L':'M')+point.map(n=>decimal(n,2)).join(' ')).join(' ');
      if(kind==='probe')svg.append(svgNode('path',{d:path+` L${right} ${bottom} L${left} ${bottom} Z`,fill:'#f2e9de',opacity:.7}));
      svg.append(svgNode('path',{d:path,fill:'none',stroke:channel.color,'stroke-dasharray':channel.dash||'none','stroke-width':2.3,'stroke-linejoin':'round','stroke-linecap':'round'}));
      const dot=svgNode('circle',{cx:x(currentTime),cy:y(0),r:4.2,fill:channel.color,stroke:'white','stroke-width':1.4});markers.push({...channel,node:dot});
    }
    const cursor=svgNode('line',{x1:x(currentTime),x2:x(currentTime),y1:top,y2:bottom,stroke:'#405f4b','stroke-width':1.3,'stroke-dasharray':'4 3'});
    svg.append(cursor,...markers.map(marker=>marker.node));
    return {svg,kind,width,height,left,right,top,bottom,x,y,cursor,markers};
  }
  function renderCharts(){
    charts.length=0;charts.push(createChart(find('pp-oes-chart'),'oes'),createChart(find('pp-probe-chart'),'probe'),createChart(find('pp-langmuir-chart'),'langmuir'));updateFrame();
  }
  function queueCharts(){if(renderFrame)return;renderFrame=requestAnimationFrame(()=>{renderFrame=0;renderCharts();});}

  const particleLayers={feed:[],chamber:[],exhaust:[]};
  for(const [kind,count] of [['feed',14],['chamber',44],['exhaust',10]]){
    const group=find(kind==='chamber'?'pp-chamber-particles':kind==='feed'?'pp-feed-particles':'pp-exhaust-particles');
    for(let i=0;i<count;i++){const dot=svgNode('circle',{cx:0,cy:0,r:kind==='chamber'?2.2+(i%3)*.45:2.7,fill:'#4d5d53',opacity:0});group.append(dot);particleLayers[kind].push(dot);}
  }
  function moveDot(dot,x,y,opacity){dot.setAttribute('cx',decimal(x,2));dot.setAttribute('cy',decimal(y,2));dot.setAttribute('opacity',decimal(clamp(opacity,0,1),3));}
  function drawProcess(sample){
    const {injectionStart,pulse,delay,dose}=scenario.params;
    const transportTime=Math.max(delay,.35),time=currentTime;
    const feedRoute=[[750,164],[750,176],[656,176],[656,192],[517,192]];
    particleLayers.feed.forEach((dot,i)=>{
      const position=reducedMotion.matches?i/(particleLayers.feed.length-1):fraction((time-injectionStart)/transportTime-i/particleLayers.feed.length),birth=time-position*transportTime;
      const visible=dose>0&&birth>=injectionStart&&birth<injectionStart+pulse&&time>=injectionStart;
      const [x,y]=pointOnRoute(feedRoute,position);moveDot(dot,x,y,visible?.75:0);
    });
    const fractionPresent=sample.inventory/(sample.inventory+3),motion=reducedMotion.matches?0:time;
    particleLayers.chamber.forEach((dot,i)=>{
      const visible=(i+.5)/particleLayers.chamber.length<fractionPresent;
      const angle=i*2.399963+motion*(.10+(i%5)*.017),radius=18+Math.sqrt((i+1)/particleLayers.chamber.length)*70;
      const x=395+Math.cos(angle)*radius,y=227+Math.sin(angle)*radius*.65;
      moveDot(dot,x,y,visible?.28+.5*fractionPresent:0);
    });
    const exhaustRoute=[[519,271],[625,271],[625,382],[727,382]];
    particleLayers.exhaust.forEach((dot,i)=>{
      const position=reducedMotion.matches?i/(particleLayers.exhaust.length-1):fraction(time/3.2+i/particleLayers.exhaust.length),[x,y]=pointOnRoute(exhaustRoute,position);
      moveDot(dot,x,y,sample.inventory>.01&&i/particleLayers.exhaust.length<fractionPresent?.5:0);
    });
    find('pp-probe-film').setAttribute('opacity',decimal(Math.min(.85,sample.probeAccum/(sample.probeAccum+1)),3));
    find('pp-plasma-glow').setAttribute('opacity',decimal(clamp(.26+.55*(sample.oes750-1),.08,.48),3));
  }
  function phaseLabel(sample){
    if(controls.blank.checked||scenario.params.dose===0)return currentTime>=scenario.params.totalTime?'대조 관측 종료':'무분말 대조';
    if(currentTime>=scenario.params.totalTime)return '관측창 종료';
    if(sample.phase==='baseline')return sample.command>0?'이송 중':'주입 전 기준';
    if(sample.phase==='injection')return sample.command>0?'챔버 유입':'잔여 이송 중';
    return '유입 종료 후 관측';
  }
  function updateFrame(){
    const sample=sampleAt(scenario,currentTime);if(!sample)return;
    timeSlider.value=String(currentTime);timeSlider.setAttribute('aria-valuetext',decimal(currentTime)+'초');
    find('pp-time-value').textContent=decimal(currentTime);
    find('pp-read-750').textContent=decimal(sample.oes750,3);find('pp-read-811').textContent=decimal(sample.oes811,3);
    find('pp-read-ne').textContent=decimal(sample.neRatio,3);
    find('pp-read-te').textContent=decimal(sample.teRatio,3);
    find('pp-lp-time').textContent=decimal(currentTime)+' s';
    find('pp-read-probe').textContent=decimal(sample.probeAccum,3);
    find('pp-read-inventory').replaceChildren(document.createTextNode(decimal(sample.inventory,2)+' '));
    const unit=document.createElement('small');unit.textContent='a.u.';find('pp-read-inventory').append(unit);
    const phase=phaseLabel(sample);if(find('pp-phase').textContent!==phase)find('pp-phase').textContent=phase;
    for(const chart of charts){const position=chart.x(currentTime);chart.cursor.setAttribute('x1',position);chart.cursor.setAttribute('x2',position);for(const marker of chart.markers){marker.node.setAttribute('cx',position);marker.node.setAttribute('cy',chart.y(sample[marker.field]));}}
    drawProcess(sample);app.dataset.time=decimal(currentTime,2);
  }
  function setTime(time){currentTime=clamp(Number(time)||0,0,scenario.params.totalTime);updateFrame();}
  function updateScenario(){
    stop();clearDownload();
    try{
      scenario=simulateScenario({...DEFAULTS,dose:controls.blank.checked?0:Number(controls.dose.value),pulse:Number(controls.pulse.value),tau:Number(controls.tau.value),delay:Number(controls.delay.value),response:controls.response.value,langmuir:controls.langmuir.value});
      currentTime=Math.min(currentTime,scenario.params.totalTime);labelControls();renderCharts();report('조건을 반영했습니다. 현재 시점은 유지하며 세 그래프를 함께 비교할 수 있습니다.');
    }catch(error){report('시나리오를 계산하지 못했습니다. 페이지를 새로고침해 주세요.',true);}
  }
  function tick(now){
    if(!playing)return;
    if(lastFrame===null)lastFrame=now;
    const elapsed=Math.min(.25,Math.max(0,(now-lastFrame)/1000));lastFrame=now;setTime(currentTime+elapsed);
    if(currentTime>=scenario.params.totalTime){stop();report('60초 시나리오의 관측창이 끝났습니다. 커서로 이전 시점을 다시 확인할 수 있습니다.');return;}
    frameId=requestAnimationFrame(tick);
  }
  play.addEventListener('click',()=>{
    if(playing)return;if(currentTime>=scenario.params.totalTime)setTime(0);
    playing=true;lastFrame=null;setButtons();report('재생 중입니다. 세 그래프와 장비 화면이 같은 시각을 표시합니다.');frameId=requestAnimationFrame(tick);
  });
  pauseButton.addEventListener('click',()=>stop(true));
  reset.addEventListener('click',()=>{stop();setTime(0);report('시간을 0초로 돌렸습니다. 공급 조건은 유지했습니다.');});
  timeSlider.addEventListener('input',()=>{stop();setTime(timeSlider.value);});
  timeSlider.addEventListener('change',()=>report(`${decimal(currentTime)}초를 선택했습니다.`));
  for(const name of ['dose','pulse','tau','delay'])controls[name].addEventListener('input',updateScenario);
  controls.response.addEventListener('change',updateScenario);
  controls.langmuir.addEventListener('change',updateScenario);
  controls.blank.addEventListener('change',()=>{
    if(controls.blank.checked){savedDose=Number(controls.dose.value);controls.dose.value='0';}
    else controls.dose.value=String(savedDose);
    updateScenario();
  });
  for(const button of app.querySelectorAll('[data-pp-dose]'))button.addEventListener('click',()=>{controls.blank.checked=false;controls.dose.value=button.dataset.ppDose;updateScenario();});
  for(const svg of [find('pp-oes-chart'),find('pp-probe-chart'),find('pp-langmuir-chart')])svg.addEventListener('pointerdown',event=>{
    if(event.button!==0&&event.pointerType==='mouse')return;
    const chart=charts.find(c=>c.svg===svg);if(!chart)return;
    const rect=svg.getBoundingClientRect(),local=(event.clientX-rect.left)*chart.width/rect.width;
    stop();setTime((local-chart.left)/(chart.right-chart.left)*scenario.params.totalTime);report(`${decimal(currentTime)}초를 선택했습니다.`);
  });
  csvButton.addEventListener('click',()=>{
    try{
      clearDownload();const csv=simulationCsv(scenario);csvUrl=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
      downloadLink.href=csvUrl;downloadLink.download='particle-process-SIMULATED.csv';downloadLink.hidden=false;csvTimer=setTimeout(clearDownload,5*60*1000);downloadLink.click();
      report('SIMULATED 표시가 포함된 가상 파형을 준비했습니다. 자동 다운로드가 시작되지 않으면 5분 안에 직접 받기 링크를 누르세요.');
    }catch(error){report('CSV를 준비하지 못했습니다. 다시 시도해 주세요.',true);}
  });
  const observer=new ResizeObserver(queueCharts);observer.observe(find('pp-oes-chart'));observer.observe(find('pp-probe-chart'));observer.observe(find('pp-langmuir-chart'));
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
  window.addEventListener('pagehide',()=>{stop();clearDownload();if(renderFrame)cancelAnimationFrame(renderFrame);renderFrame=0;});
  reducedMotion.addEventListener('change',()=>{find('pp-motion-note').hidden=!reducedMotion.matches;if(reducedMotion.matches)stop();updateFrame();});
  find('pp-motion-note').hidden=!reducedMotion.matches;
  timeSlider.disabled=false;csvButton.disabled=false;setButtons();labelControls();renderCharts();
  report('준비되었습니다. 재생하거나 시간 슬라이더로 원하는 시점을 확인하세요.');
  return {stop,resize:queueCharts};
}

if(typeof document!=='undefined'){
  const app=document.querySelector('[data-particle-app]');
  if(app){try{mountParticleSimulator(app);}catch(error){const status=app.querySelector('#pp-status');if(status){status.textContent='시뮬레이션을 열지 못했습니다. 새로고침 후 다시 확인해 주세요.';status.classList.add('pp-error');}}}
}
