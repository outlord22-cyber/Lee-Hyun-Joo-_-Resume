// Each point in an association plot represents one independent injection.
// The time traces alone are decimated, keeping each pixel's extrema.
const palette = ['#1d7964','#4a64af','#ae5826','#66766f'];
const ink = '#465e57', ns = 'http://www.w3.org/2000/svg';
const isNumber = Number.isFinite;
function html(parent, tag, text) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  parent.append(node);
  return node;
}
function svg(parent, tag, attributes, text) {
  const node = document.createElementNS(ns, tag);
  for (const [name,value] of Object.entries(attributes)) node.setAttribute(name,String(value));
  if (text !== undefined) node.textContent = text;
  parent.append(node);
  return node;
}
function fmt(value, digits=4) {
  if (value === 0) return '0';
  if (Math.abs(value)<.0001 || Math.abs(value)>=1e5) return value.toExponential(2);
  return String(Number(value.toPrecision(digits)));
}
function domain(list, pad, lowerLimit = -Infinity) {
  let min=Infinity, max=-Infinity;
  for (const n of list) if (isNumber(n)) { min=Math.min(min,n);max=Math.max(max,n); }
  if (min===Infinity) return [0,1];
  const margin = min===max ? Math.abs(min)*.05 || .1 : (max-min)*pad;
  return [Math.max(lowerLimit,min-margin),max+margin];
}
function ticks([min,max],n) {
  const raw=(max-min)/n;
  const scale=10**Math.floor(Math.log10(raw));
  const step=([1,2,2.5,5,10].find(k=>k*scale>=raw) || 10)*scale;
  const ticks=[];
  if (!isNumber(step) || step<=0) return ticks;
  for (let i=0;i<=n+1;i++) {
    const v=(Math.ceil(min/step-1e-9)+i)*step;
    if (v>max+step*1e-9) break;
    ticks.push(v);
  }
  return ticks;
}
function makeCard(parent,title,demo,wide=false) {
  const card=html(parent,'section');
  card.className='vm-card';
  card.style.minWidth='0';
  if(wide)card.style.gridColumn='1 / -1';
  const header=html(card,'header');
  html(header,'h3',title);
  if(demo)html(header,'small','가상 예시').style.color='#934d21';
  return card;
}
function note(card,content) {
  const n=html(card,'small',content);
  n.style.cssText='display:block;margin-top:8px;line-height:1.6;overflow-wrap:anywhere;color:#50675d;font-size:13px';
}
function legend(card,items) {
  const wrap=html(card,'div');
  wrap.style.cssText='display:flex;flex-wrap:wrap;gap:6px 16px;margin-top:8px;align-items:center';
  for(const [label,color,shape] of items) {
    const part=html(wrap,'small');
    part.style.cssText='display:inline-flex;align-items:center;gap:6px;color:#3a5348;line-height:1.5;font-size:13px';
    const key=html(part,'span',shape);
    key.style.color=color;
    key.style.fontWeight='700';
    part.append(document.createTextNode(label));
  }
}
function axes(card,xd,yd,xlabel,ylabel,band,baseline) {
  const cs=getComputedStyle(card);
  const w=Math.max(245,Math.round(card.clientWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight)) || 390);
  const h=w<340?224:244;
  const plot=svg(card,'svg',{role:'img','aria-label':card.closest('.vm-card').querySelector('h3').textContent+' · 가로축 '+xlabel+' · 세로축 '+ylabel,
    viewBox:'0 0 '+w+' '+h,width:'100%',height:h});
  plot.style.cssText='display:block;width:100%;height:auto;margin:9px 0 3px;overflow:visible';
  const yt=ticks(yd,5), xt=ticks(xd,w<400?4:Math.min(9,Math.floor(w/75)));
  const left=Math.max(43,...yt.map(t=>fmt(t,6).length*7.2+11)), right=w-16, top=31, bottom=h-46;
  const x=t=>left+(t-xd[0])/(xd[1]-xd[0])*(right-left);
  const y=v=>bottom-(v-yd[0])/(yd[1]-yd[0])*(bottom-top);
  const label=(xx,yy,txt,anchor='start')=>svg(plot,'text',{x:xx,y:yy,fill:ink,'text-anchor':anchor,'font-size':12},txt);
  label(0,16,ylabel);
  label((left+right)/2,h-4,xlabel,'middle');
  if (band) svg(plot,'rect',{x:x(band.start_s),y:top,width:x(band.stop_s)-x(band.start_s),height:bottom-top,fill:'#e3f1e9'});
  for(const tick of yt) {
    svg(plot,'line',{x1:left,x2:right,y1:y(tick),y2:y(tick),stroke:'#dbe5df'});
    label(left-8,y(tick)+4,fmt(tick,6),'end');
  }
  let prior=-Infinity;
  for(const tick of xt) {
    const title=fmt(tick,6), offset=Math.min(x(tick),w-title.length*3.7);
    if(offset-title.length*3.7<prior+5)continue;
    prior=offset+title.length*3.7;
    svg(plot,'line',{x1:x(tick),x2:x(tick),y1:bottom,y2:bottom+4,stroke:'#9db3a6'});
    label(offset,bottom+19,title,'middle');
  }
  svg(plot,'path',{d:'M'+left+' '+top+'V'+bottom+'H'+right,stroke:'#afc0b6',fill:'none'});
  if(isNumber(baseline)&&baseline>=yd[0]&&baseline<=yd[1])
    svg(plot,'line',{x1:left,x2:right,y1:y(baseline),y2:y(baseline),stroke:'#70887b','stroke-dasharray':'4 4'});
  return {plot,x,y};
}
function trace(points,line,chart,dashed) {
  const {plot,x,y}=chart;
  const selected=[];
  let i=0;
  while(i<points.length){
    const first=i, bucket=Math.floor(x(points[i].t));
    let lo=i, hi=i;
    while(++i<points.length && Math.floor(x(points[i].t))===bucket) {
      if(line.value(points[i])<line.value(points[lo]))lo=i;
      if(line.value(points[i])>line.value(points[hi]))hi=i;
    }
    for(const ix of new Set([first,Math.min(lo,hi),Math.max(lo,hi),i-1]))selected.push(points[ix]);
  }
  const path=selected.map(p=>x(p.t).toFixed(2)+' '+y(line.value(p)).toFixed(2)).join('L');
  const node=svg(plot,'path',{d:'M'+path,fill:'none',stroke:line.color,'stroke-width':dashed?1.7:2.2,
    'stroke-linejoin':'round','stroke-linecap':'round','stroke-dasharray':dashed?'5 5':'none',opacity:dashed?.8:1});
  svg(node,'title',{},line.title);
}
function drawTraces(card,rows,signals,probe) {
  const active=rows[0];
  if(probe&&!isNumber(active.baselineProbe)){
    note(card,'선택한 실험에 프로브 신호가 없습니다. probe 열에 전 구간의 원신호를 입력하거나 프로브를 측정한 회차를 선택하세요.');
    return;
  }
  const series=[];
  const range=[],times=[];
  for(const [i,r] of rows.entries()){
    const points=signals.get(r.id);
    if (!points?.length)continue;
    times.push(points[0].t,points.at(-1).t);
    if(probe && !isNumber(r.baselineProbe)) continue;
    const channels=probe?[['프로브',palette[2],p=>p.probe]]:[
      ['Ar I 750.4 nm',palette[0],p=>p.ar750/r.baseline750],
      ['Ar I 811.5 nm',palette[1],p=>p.ar811/r.baseline811]
    ];
    for(const [name,color,value] of channels) {
      const [min,max]=domain(points.map(value),0);
      range.push(min,max);
      series.push({title:r.id+' · '+name,name,color,value,points,dashed:i===1});
    }
  }
  if(!series.length){note(card,'선택한 회차에 파형이 없습니다.');return;}
  const unit=probe?(active.probe_unit||'단위 미기록'):'I/I₀';
  const chart=axes(card,domain(times,0),domain(range,.09),'경과시간 (s)',probe?'원신호 ('+unit.slice(0,20)+')':'상대강도 '+unit,active,probe?active.baselineProbe:1);
  for(const s of series)trace(s.points,s,chart,s.dashed);
  legend(card,series.filter(s=>!s.dashed).map(s=>[s.name,s.color,'━']));
  const comparison=rows[1]?(series.some(s=>s.dashed)?' · 점선 '+rows[1].id:' · 비교 신호 없음'):'';
  note(card,'실선 '+active.id+comparison+' · 연녹색은 선택한 실험의 '+(active.kind==='blank'?'대조 조작':'주입 명령')+' 구간입니다.');
}
function scatter(card,rows,active,xkey,ykey,rawUnit) {
  const byGrade=xkey==='probeDelta';
  const valid=rows.filter(r=>r.kind==='sample'&&isNumber(r[xkey])&&isNumber(r[ykey]));
  if(!valid.length) {
    note(card,byGrade?'프로브와 OES를 함께 측정한 분말 실험이 필요합니다.':ykey==='recovery750'?'D50을 입력하고 회복이 확인된 실험이 필요합니다. 회복이 확인되지 않은 값은 제외합니다.':'실측한 d50_um을 분말 실험에 입력하면 입경별 변화를 비교할 수 있습니다.');
    return;
  }
  const xname=byGrade?'프로브 변화량 ('+rawUnit.slice(0,15)+')':'D50 (µm)';
  const yname=ykey==='delta750'?'Ar 750.4 nm 최대 변화율 (%)':'Ar 750.4 nm 회복시간 (s)';
  const keys=byGrade?['S','M','L','']:['low','medium','high'];
  const names=byGrade?['S 등급','M 등급','L 등급','등급 미지정']:['저공급','중공급','고공급'];
  const shapes=['●','■','◆','▲'],used=new Set();
  const {plot,x,y}=axes(card,domain(valid.map(r=>r[xkey]),.115,byGrade?-Infinity:0),domain(valid.map(r=>r[ykey]),.12,ykey==='delta750'?-Infinity:0),xname,yname,null,0);
  const ordered=valid.sort((a,b)=>Number(a===active)-Number(b===active));
  for(const r of ordered) {
    const i=keys.indexOf(byGrade?r.label:r.dose_group);
    if(i<0)continue;
    used.add(i);
    const px=x(r[xkey]), py=y(r[ykey]);
    const title=[r.id,names[i],xname+' '+fmt(r[xkey]),yname+' '+fmt(r[ykey])].join(' · ');
    const g=svg(plot,'g',{transform:'translate('+px+' '+py+')','aria-label':title,role:'img'});
    svg(g,'title',{},title);
    if(r===active)svg(g,'circle',{r:8,stroke:'#183b31','stroke-width':1.4,fill:'none'});
    const attrs={stroke:'white','stroke-width':.9,fill:palette[i],opacity:.9};
    if(i===0)svg(g,'circle',{r:4.6,...attrs});
    else svg(g,'path',{d:['','M-4 -4H4V4H-4Z','M0 -6L6 0L0 6L-6 0Z','M0 -6L6 4H-6Z'][i],...attrs});
  }
  legend(card,names.flatMap((name,i)=>used.has(i)?[[name,palette[i],shapes[i]]]:[]));
  note(card,valid.length+'개 실험 · '+(valid.includes(active)?'테두리는 선택한 실험입니다. ':'')+(ykey==='recovery750'?'회복 미확인 값은 제외합니다.':'각 점에 마우스를 올리면 실험 ID와 값이 보입니다.'));
}
export function renderPlots(container,data,selectedId,compareId='',demo=false) {
  container.replaceChildren();
  container.classList.add('vm-grid');
  const rows=data?.rows||[];
  const chosen=rows.find(r=>r.id===selectedId)||rows[0];
  if(!chosen){
    note(container,'실험 파일을 불러오거나 예시 데이터를 선택하면 파형과 입경별 그래프가 표시됩니다.');
    return;
  }
  const extra=rows.find(r=>r.id===compareId&&r!==chosen);
  const pair=extra?[chosen,extra]:[chosen];
  drawTraces(makeCard(container,'OES 상대강도',demo),pair,data.signals,false);
  drawTraces(makeCard(container,'증착막 프로브 원신호',demo),pair,data.signals,true);
  scatter(makeCard(container,'입경별 Ar 발광 변화',demo),rows,chosen,'d50_um','delta750');
  scatter(makeCard(container,'입경별 회복시간',demo),rows,chosen,'d50_um','recovery750');
  const units=rows.filter(r=>isNumber(r.probeDelta));
  const unit=units.length&&units.every(r=>r.probe_unit)?units[0].probe_unit:'단위 미확인';
  scatter(makeCard(container,'프로브 변화량과 Ar 발광 변화',demo,true),rows,chosen,'probeDelta','delta750',unit);
}

// Align each run on the valve command. Never impute missing sensor samples
// or average waveforms with different time grids.
export function drawDoseTime(container,rows,signals,channel,colors,unit) {
  container.replaceChildren();
  const probe=channel==='probe', lines=[], times=[], values=[0];
  for (const r of rows) {
    if(probe&&!isNumber(r.baselineProbe))continue;
    const base=channel==='ar750'?r.baseline750:r.baseline811;
    const pts=signals.get(r.id).map(p=>({t:p.t-r.start_s,
      v:probe?p.probe-r.baselineProbe:100*(p[channel]/base-1)}));
    times.push(pts[0].t,pts.at(-1).t);
    for(const p of pts) values.push(p.v);
    lines.push({pts,r});
  }
  if (!lines.length) {
    note(container,probe?'선택한 조건의 증착막 프로브 시계열이 없습니다.':'표시할 시료나 대조 회차가 없습니다.');
    return;
  }
  const durations=new Set(lines.map(l=>l.r.duration));
  const band=durations.size===1?{start_s:0,stop_s:lines[0].r.duration}:null;
  const chart=axes(container,domain(times,0),domain(values,.08),'주입 시작 기준 시간 (s)',
    probe?'증착막 변화 ('+unit.slice(0,14)+')':'주입 전 대비 발광 변화 (%)',band,0);
  if(!band) svg(chart.plot,'line',{x1:chart.x(0),x2:chart.x(0),y1:31,y2:'78%',stroke:ink,'stroke-dasharray':'3 3'});
  for(const {pts,r} of lines){
    trace(pts,{value:p=>p.v,color:colors[r.dose_group],title:r.id+' · '+r.mass_mg+' mg'},chart,r.kind==='blank');
    const path=chart.plot.lastElementChild;
    path.setAttribute('stroke-width',1.65);
    path.setAttribute('opacity',lines.length>20?.44:.78);
  }
  note(container,lines.length+'회차의 개별 파형 · '+(band?'연녹색은 주입 구간입니다.':'주입 시간이 달라 시작점만 맞췄습니다.')+
      (probe?' 주입 전 평균을 뺀 값입니다.':'')+(rows.length!==lines.length?' 누락된 파형은 제외했습니다.':''));
}
