import {templates, demoData, loadData} from './data.mjs?v=dose1';
import {CLASSES, evaluateModels, predictRun} from './model.mjs';
import {renderPlots,drawDoseTime} from './charts.mjs?v=dose1';
import {summarizeDose,doseCsv,filterDoseRows} from './dose.mjs';
import {drawDosePlot} from './dose-plot.mjs';

const $=id=>document.getElementById(id);
const views=['input','dose','signal','model','guide'];
const names={mean750:'Ar 750.4 주입 중 평균 변화 (%)',mean811:'Ar 811.5 주입 중 평균 변화 (%)',
  deltaNe:'랑뮤어 전자 밀도 변화 (%)',deltaTe:'랑뮤어 전자 온도 변화 (%)',deltaVp:'플라즈마 전위차 (V)',deltaVf:'부유 전위차 (V)',
  delta750:'Ar 750.4 최대 변화 (%)',delta811:'Ar 811.5 최대 변화 (%)',ratioChange:'Ar 750.4/811.5 선비 변화 (%)',
  slope750:'Ar 750.4 초기 기울기 (%/s)',area750:'Ar 750.4 변화 면적 (%·s)',delay750:'Ar 750.4 응답 지연 (s)',
  peakTime750:'Ar 750.4 최대 변화 시각 (주입 후 s)',recovery750:'Ar 750.4 회복시간 (s)',fluct750:'Ar 750.4 주입 중 표준편차 (%p)',
  probeDelta:'프로브 변화량',probeSlope:'프로브 기울기 (원단위/s)',probeDelay:'프로브 응답 지연 (s)',lag:'프로브 − OES 지연 (s)',
  probeTail:'종료 후 프로브 변화량',correlation:'Ar 750.4·프로브 상관계수',delta751:'Ar 751.5 최대 변화 (%)',delta763:'Ar 763.5 최대 변화 (%)',
  delta777:'O 777 최대 변화 (%)',delta844:'O 844.6 최대 변화 (%)',baseline750:'주입 전 Ar 750.4 평균',baseline811:'주입 전 Ar 811.5 평균',
  baselineProbe:'주입 전 프로브 평균',mass_mg:'공급 질량 (mg)',duration:'주입시간 (s)',rf_w:'RF 순방향 (W)',reflected_w:'RF 반사 (W)',
  pressure_mtorr:'압력 (mTorr)',ar_sccm:'Ar (sccm)',o2_sccm:'O₂ (sccm)',carrier_sccm:'이송 가스 (sccm)'};
const keys=Object.keys(names);
const num=(v,d=3)=>Number.isFinite(v)?String(+v.toFixed(d)):'—';
const pct=v=>Number.isFinite(v)?(v*100).toFixed(1)+'%':'—';
const kind=r=>r.kind==='blank'?'무분말':r.kind==='unknown'?'미지 시료':r.label||'등급 미확인';
const runName=r=>r.id+' · '+kind(r)+' · '+r.dose_group;
const idRow=id=>data?.rows.find(r=>r.id===id);
let data=null, demo=false, active='input', fitting=null, fittingRows=[], selected='', compared='', previewData;
const synthetic=()=>previewData??=demoData();
function el(tag,text,cls){
  const node=document.createElement(tag);
  if(text!==undefined)node.textContent=text;
  if(cls)node.className=cls;
  return node;
}
function select(node,pairs,selectedValue){
  node.replaceChildren(...pairs.map(([value,label])=>new Option(label,value)));
  if(pairs.some(([v])=>v===selectedValue))node.value=selectedValue;
  node.disabled=!pairs.length;
}
function table(node,cols,rows){
  const tab=el('table'),head=tab.createTHead().insertRow(),body=tab.createTBody();
  for(const label of cols){const th=el('th',label);th.scope='col';head.append(th);}
  for(const row of rows){
    const tr=body.insertRow();
    row.forEach((value,i)=>{const cell=el(i?'td':'th',value??'—');if(!i)cell.scope='row';tr.append(cell);});
  }
  node.replaceChildren(tab);
}
function metrics(nodeId,items){
  $(nodeId).replaceChildren(...items.map(([label,value])=>{
    const box=el('div');box.append(el('span',label),el('strong',value));return box;
  }));
}
function csv(rows){
  function quote(v){
    let s=String(v??'');
    if(typeof v==='string'&&/^[\s]*[=+@-]/.test(s))s="'"+s;
    return '"'+s.replaceAll('"','""')+'"';
  }
  return '\uFEFF'+rows.map(row=>row.map(quote).join(',')).join('\r\n')+'\r\n';
}
function download(name,content){
  const href=URL.createObjectURL(new Blob([content],{type:'text/csv;charset=utf-8'}));
  const a=el('a');a.href=href;a.download=name;document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(href),60000);
}
function notice(text,error=false){
  $('vm-message').hidden=!text;
  $('vm-message').textContent=text;
  $('vm-message').classList.toggle('vm-error',error);
}
function change(view,jump=true){
  if(!views.includes(view))view='input';
  active=view;
  for(const v of views)$('vm-'+v).hidden=v!==view;
  document.querySelectorAll('#vm-nav button').forEach(b=>{
    if(b.dataset.view===view)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
  });
  if(data&&(view==='signal'||view==='dose'))draw();
  if(jump)$('vm-bar').scrollIntoView({block:'start'});
}
function navigate(view){
  if(location.hash!=='#'+view)history.pushState(null,'','#'+view);
  change(view);
}
function refreshMode(){
  const n=data?.rows.length;
  $('vm-mode').textContent=!data?'실측 데이터 대기 중':(demo?'가상 예시 · 실측 성능 아님':'사용자 입력 · 로컬 분석')+'　'+n+'회차';
  $('vm-mode').classList.toggle('is-demo',demo);
  $('clear').hidden=!data;
  $('demo').textContent=demo?'공급량 예시 다시 보기':'공급량 예시 보기';
  document.querySelectorAll('#vm .vm-filled').forEach(n=>n.hidden=!data);
  document.querySelectorAll('#vm .vm-empty').forEach(n=>n.hidden=!!data);
}
function resetFit(){
  fitting=null;fittingRows=[];
  $('results').hidden=true;$('validation-out').disabled=true;
  for(const id of ['model-table','predictions','importance','matrix','grade-plot','fold-rows','focus-model','target'])$(id).replaceChildren();
  $('prediction-out').onclick=null;
  $('train-notice').textContent='검증 기준을 선택하고 학습을 실행하세요. 각 등급이 두 그룹 이상에 있어야 합니다. 입도 정답과 실험 ID는 모델 입력에서 제외합니다.';
  $('prediction-out').hidden=true;
}
function selectRun(){
  selected=$('run').value;
  const row=idRow(selected);
  if(!row)return;
  select($('compare'),[['','비교 안 함'],...data.rows.filter(r=>r.id!==selected).map(r=>[r.id,runName(r)])],compared);
  compared=$('compare').value;
  const other=idRow(compared);
  const unit=row.probe_unit||'원단위';
  $('run-info').textContent=[row.date,row.id,kind(row),row.mass_mg==null?'투입량 미확인':num(row.mass_mg,5)+' mg','주입 '+row.start_s+'–'+row.stop_s+' s',row.count+'개 시점',row.d50_um?'D50 '+num(row.d50_um)+' µm':'',row.probeDelta==null?'프로브 없음':'프로브 '+unit].filter(Boolean).join('  ·  ');
  metrics('vm-metrics',[['Ar 750.4 최대 변화',num(row.delta750,2)+'%'],['Ar 811.5 최대 변화',num(row.delta811,2)+'%'],['회복시간',row.recovery750==null?'미확인':num(row.recovery750)+' s'],['프로브 변화량',row.probeDelta==null?'—':num(row.probeDelta)+' '+unit]]);
  table($('features'),['계산 항목',row.id,...(other?[other.id,'차이 (선택 − 비교)']:[])],
    keys.map(k=>[names[k],num(row[k],5),...(other?[num(other[k],5),num(Number.isFinite(row[k])&&Number.isFinite(other[k])?row[k]-other[k]:null,5)]:[])]));
  if(active==='signal')draw();
}
function draw(){if(active==='dose'&&data)renderDose();if(active==='signal' && data && selected)renderPlots($('plots'),data,selected,compared,demo);}
let resizeTimer;
window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(draw,100);});
function renderCoverage(){
  const rows=eligible().filter(r=>r.kind==='sample'&&r.label);
  metrics('coverage',[...CLASSES.map(c=>[c+' 등급',rows.filter(r=>r.label===c).length+'회']),['검증 그룹',new Set(rows.map(r=>r[$('split').value])).size+'개']]);
}
function eligible(){
  return $('common').checked?data.rows.filter(r=>r.kind!=='sample'||(Number.isFinite(r.probeDelta)&&Number.isFinite(r.mass_mg))):data.rows;
}
function install(source,isDemo){
  const parsed=loadData(source.runs,source.signals,{demo:isDemo});
  data=parsed;demo=isDemo;
  resetFit();refreshMode();
  $('common').checked=false;$('split').value='date';
  renderCoverage();
  const rows=data.rows;
  table($('runs'),['실험 ID','날짜','등급','공급량','질량 (mg)','D50 (µm)','측정 방법','시점 수','프로브'],
    rows.map(r=>[r.id,r.date,kind(r),r.dose_group,num(r.mass_mg,5),num(r.d50_um),r.size_method||'—',r.count,r.probeDelta==null?'없음':r.probe_unit||'단위 미입력']));
  selected=(rows.find(r=>r.kind==='sample'&&r.label==='M'&&r.dose_group==='medium')||rows.find(r=>r.kind==='sample')||rows[0]).id;
  compared=rows.find(r=>r.kind==='blank'&&r.id!==selected)?.id||'';
  select($('run'),rows.map(r=>[r.id,runName(r)]),selected);
  selectRun();
  setupDose();
  notice(parsed.warnings.slice(0,5).join(' · ')+(parsed.warnings.length>5?' 외 '+(parsed.warnings.length-5)+'건':''));
  $('input-state').textContent=demo?'예시 분석 중':'실측 파일 '+rows.length+'회차를 읽었습니다.';
  navigate(rows.some(r=>r.kind==='sample')?'dose':'signal');
}
function resetFiles(){
  for(const id of ['runs-file','signals-file','runs-text','signals-text'])$(id).value='';
}
function clearAll(){
  data=null;demo=false;selected=compared='';
  resetFiles();resetFit();refreshMode();notice('');
  $('dose-out').onclick=null;
  for(const k of ['size','material','lot','duration','metric','label','status','badge','plot','time','key','points','table','table-label','meaning','help','warnings'])$('dose-'+k).replaceChildren();
  for(const id of ['run','compare','run-info','plots','vm-metrics','coverage','features','runs','input-state'])$(id).replaceChildren();
  navigate('input');
}
for(const k of ['runs','signals']){
  $(k+'-template').onclick=()=>download('particle-'+k+'-template.csv',templates()[k]);
  $(k+'-demo').onclick=()=>download('DEMO-particle-'+k+'.csv',synthetic()[k]);
  $(k+'-text').oninput=()=>{if($(k+'-text').value.trim())$(k+'-file').value='';};
  $(k+'-file').onchange=()=>{if($(k+'-file').files.length)$(k+'-text').value='';};
}
$('sample-format').onclick=()=>{
  const box=$('sample-box');box.hidden=!box.hidden;
  $('sample-format').textContent=box.hidden?'작성 예시 보기':'작성 예시 닫기';
  if(!box.hidden)for(const k of ['runs','signals'])$('sample-'+k).textContent=synthetic()[k].split('\r\n').filter((s,i)=>i===0||s.startsWith('DEMO-06,')).slice(0,4).join('\n');
};
async function readSource(k){
  const f=$(k+'-file').files[0],t=$(k+'-text').value;
  if(!f&&!t.trim())throw Error((k==='runs'?'실험 조건':'시간별 계측 신호')+' CSV를 선택하거나 내용을 붙여넣어 주세요.');
  return f?f.text():t;
}
$('import').onclick=async()=>{
  const button=$('import');
  button.disabled=true;$('demo').disabled=true;$('clear').disabled=true;
  try{
    const [runs,signals]=await Promise.all([readSource('runs'),readSource('signals')]);
    install({runs,signals},false);resetFiles();
  }catch(e){notice('불러오기 실패 · '+e.message+(data?' 기존 분석은 유지됩니다.':''),true);$('vm-message').scrollIntoView({block:'center'});}
  finally{button.disabled=false;$('demo').disabled=false;$('clear').disabled=false;}
};
$('demo').onclick=()=>{
  if(demo){navigate('dose');return;}
  if(data&&!window.confirm('예시로 전환하면 현재 분석이 지워집니다. 원본은 다시 불러올 수 있습니다. 전환할까요?'))return;
  try{install(synthetic(),true);}catch(e){notice(e.message,true);}
};
$('clear').onclick=clearAll;
$('dose-demo').onclick=()=>$('demo').click();
$('run').onchange=selectRun;
$('compare').onchange=()=>{compared=$('compare').value;selectRun();};
$('features-out').onclick=()=>{
  const cols=['id','date','kind','dose_group','label','d50_um','start_s','stop_s','count','probe_unit',...keys];
  download((demo?'DEMO-':'')+'particle-features.csv',csv([['data_kind',...cols],...data.rows.map(r=>[demo?'demo':'measured',...cols.map(k=>r[k])])]));
};
function bar(parent,label,value){
  const line=el('div',undefined,'vm-score');
  const gauge=el('div'),fill=el('i');
  fill.style.width=(value*100)+'%';gauge.append(fill);
  line.append(el('span',label),gauge,el('strong',pct(value)));parent.append(line);
}
function detail(){
  const m=fitting?.models.find(x=>x.id===$('focus-model').value);
  if(!m?.available)return;
  const mat=$('matrix');
  table(mat,['실제 / 예측',...CLASSES],m.matrix.map((row,i)=>[CLASSES[i],...row]));
  for(const [i,tr] of Array.from(mat.querySelectorAll('tbody tr')).entries()){
    tr.cells[i+1].className='vm-diagonal';
  }
  const box=$('importance');box.replaceChildren();
  for(const f of m.importance.slice(0,6))bar(box,names[f.key]||f.key,f.value);
  if(!m.importance.length)box.append(el('p','등급 간 차이를 계산할 수 있는 특징이 없습니다.'));
  gradePlot(m);
  table($('fold-rows'),['실험 ID','검증 그룹','실측 D50 (µm)','실제','최다 득표','득표율','보류 기준'],
    m.predictions.map(p=>[p.id,p.group,num(idRow(p.id)?.d50_um),p.actual,p.predicted,pct(p.score),p.abstain?'해당':'—']));
}
function gradePlot(m){
  const host=$('grade-plot');
  const points=m.predictions.map(p=>({...p,d:idRow(p.id).d50_um}));
  const max=points.reduce((v,p)=>Math.max(v,p.d),0)*1.08;
  const axis=el('div',undefined,'vm-grade-plot');
  for(const c of [...CLASSES].reverse()){
    const band=el('div',undefined,'vm-class-band');
    band.append(el('span','예측 '+c));
    const line=el('div');
    const levels=[];
    points.filter(p=>p.predicted===c).sort((a,b)=>a.d-b.d).forEach(p=>{
      const x=100*p.d/max;
      let lane=levels.findIndex(last=>x-last>5);
      if(lane===-1)lane=levels.length;
      levels[lane]=x;
      const dot=el('i',p.actual===c?'●':'×',p.actual===c?'correct':'miss');
      dot.style.left=x+'%';dot.style.top=(4+lane*15)+'px';
      dot.title=p.id+' · D50 '+num(p.d)+' µm · 실측 '+p.actual+' · 최다 득표 '+c;
      line.append(dot);
    });
    line.style.height=Math.max(34,levels.length*15+10)+'px';
    band.append(line);axis.append(band);
  }
  const ticks=el('div',undefined,'vm-axis');
  for(let i=0;i<=4;i++)ticks.append(el('span',num(i*max/4,2)));
  axis.append(ticks);
  host.replaceChildren(axis,el('p','가로축은 실측 D50 (µm), 세로축은 최다 득표 등급입니다. 녹색 원은 일치, 주황색 ×는 불일치입니다. 한 등급 안의 세로 간격은 겹침을 줄이기 위한 표시입니다.','vm-sub'));
}
function resetPrediction(){
  const target=$('target').value;
  $('predict').disabled=!target;
  $('prediction-out').hidden=true;
  $('predictions').replaceChildren(el('p',target?'실측 정답을 모르는 회차의 OES·프로브 신호를 학습 회차와 비교합니다.':'미지 회차가 없습니다. 실험 조건 파일에 새 ID로 kind를 unknown으로 입력하고 입경과 등급은 비우세요.'));
}
function train(){
  resetFit();
  fittingRows=eligible();
  fitting=evaluateModels(fittingRows,$('split').value);
  const good=fitting.models.filter(m=>m.available);
  const desc=demo?'가상 데이터로 계산한 예시입니다. 실제 실험의 성능으로 해석할 수 없습니다. ':'';
  const reasons=new Map();
  for(const m of fitting.models.filter(m=>!m.available))reasons.set(m.reason,[...(reasons.get(m.reason)||[]),m.name]);
  const blocked=[...reasons].map(([reason,models])=>(models.length===4?'':models.join(', ')+' · ')+reason).join(' ');
  $('train-notice').textContent=desc+(good.length?'검증을 마친 입력 조합 '+good.length+'개. ':'검증할 실험이 부족합니다. ')+blocked;
  if(!good.length)return;
  $('results').hidden=false;
  $('validation-out').disabled=false;
  table($('model-table'),['입력 조합','실험 수','그룹 수','정확도','Macro F1','보류 비율'],
    fitting.models.map(m=>[m.name,m.n,m.available?m.folds:'—',pct(m.accuracy),num(m.macroF1),pct(m.abstentionRate)]));
  select($('focus-model'),good.map(m=>[m.id,m.name]),'combined');detail();
  const targets=data.rows.filter(r=>r.kind==='unknown').map(r=>[r.id,r.id+' · '+r.dose_group]);
  select($('target'),targets.length?targets:[['','미지 시료 없음']]);$('target').disabled=!targets.length;
  resetPrediction();
}
function predict(){
  const target=idRow($('target').value);
  if(!target||!fitting)return;
  const box=$('predictions');
  box.replaceChildren(el('p',(demo?'가상 예시 · ':'')+target.id+'의 등급별 가중 득표율입니다. 득표율은 정답 확률이 아닙니다. 공정 로그는 공급량의 영향을 확인하는 대조 모델입니다.','vm-note'));
  const grid=el('div',undefined,'vm-grid');box.append(grid);
  const exportRows=[['data_kind','id','model','validation_group','prediction','reason','vote_S','vote_M','vote_L','n_training']];
  for(const model of fitting.models){
    const card=el('section',undefined,'vm-card');
    const h=el('header');card.append(h);grid.append(card);
    const result=model.available?predictRun(fittingRows,model.id,target):{abstain:true,reason:model.reason};
    exportRows.push([demo?'demo':'measured',target.id,model.id,fitting.groupKey,result.abstain?'abstain':result.predicted,result.reason,
      ...CLASSES.map(c=>result.scores?.[c]),model.n]);
    h.append(el('h3',model.name),el('strong',result.abstain?'판정 보류':result.predicted+' 등급',result.abstain?'vm-defer':'vm-grade'));
    if(result.abstain){card.append(el('p',result.reason));continue;}
    for(const grade of CLASSES)bar(card,grade,result.scores[grade]);
    const info=el('details');info.append(el('summary','비교한 학습 실험과 입력 특징'));
    info.append(el('p','가까운 순서로 최대 3건을 표시합니다. 투표 참여 '+result.neighborCount+'건'));
    for(const n of result.neighbors)info.append(el('p',n.id+' · '+n.label+' 등급 · 거리 '+num(n.distance)));
    info.append(el('p',result.keys.map(k=>names[k]||k).join(' · ')));card.append(info);
  }
  $('prediction-out').hidden=false;
  $('prediction-out').onclick=()=>download((demo?'DEMO-':'')+'particle-prediction.csv',csv(exportRows));
}
$('validation-out').onclick=()=>{
  if(!fitting)return;
  const rows=[['data_kind','split','model','run_id','held_out_group','actual_d50_um','actual_class','top_vote_class','top_vote_share','would_abstain','accuracy','macro_f1','abstention_rate']];
  for(const m of fitting.models)for(const p of m.predictions)rows.push([demo?'demo':'measured',fitting.groupKey,m.id,p.id,p.group,idRow(p.id).d50_um,p.actual,p.predicted,p.score,p.abstain,m.accuracy,m.macroF1,m.abstentionRate]);
  download((demo?'DEMO-':'')+'particle-validation-'+fitting.groupKey+'.csv',csv(rows));
};
for(const field of ['split','common'])$(field).onchange=()=>{resetFit();renderCoverage();};
$('train').onclick=train;$('predict').onclick=predict;
$('target').onchange=resetPrediction;$('focus-model').onchange=detail;
document.querySelectorAll('#vm button[data-view]').forEach(b=>b.onclick=()=>navigate(b.dataset.view));
function restorePage(){
  const hash=location.hash.slice(1);
  if(hash==='vm-schema'){change('input',false);$('vm-schema').scrollIntoView();return;}
  change(hash||'input',!!hash);
}
window.addEventListener('popstate',restorePage);

// Dose comparisons are descriptive. They do not depend on a fitted size model.
const doseColors={blank:'#64748b',low:'#23775f',medium:'#336caa',high:'#ad5928'};
const doseNames={blank:'무분말',low:'저공급',medium:'중공급',high:'고공급'};
const doseFields=['mean750','mean811','delta750','delta811','ratioChange','area750','slope750','delay750',
  'recovery750','probeDelta','probeSlope','probeDelay','deltaNe','deltaTe','deltaVp','deltaVf','delta751','delta763','delta777','delta844'];
const doseNum=v=>Number.isFinite(v)?String(+v.toPrecision(4)):'—';
const doseValue=k=>$('dose-'+k).value;
const criterion=k=>doseValue(k)==='*'?null:doseValue(k).slice(1);
function doseOptions(){
  return {size:doseValue('size'),axis:doseValue('axis'),metric:doseValue('metric'),
    material:criterion('material'),lot:criterion('lot'),duration:criterion('duration')===null?null:Number(criterion('duration'))};
}
function setDoseFilters(start=0){
  let samples=data.rows.filter(r=>r.kind==='sample'&&r.label===doseValue('size'));
  for(const [i,k] of ['material','lot','duration'].entries()){
    if (i>=start){
      const vals=[...new Set(samples.map(r=>r[k]))];
      if(k==='duration')vals.sort((a,b)=>a-b);
      const options=vals.map(v=>[':'+v,k==='duration'?doseNum(v)+' s':v||'미기재']);
      if(vals.length!==1) options.push(['*','전체']);
      select($('dose-'+k),options,k==='duration'&&vals.length>1?'*':options[0][0]);
    }
    const value=criterion(k);
    if(value!=null)samples=samples.filter(r=>String(r[k])===value);
  }
}
function setupDose(){
  const sizes=new Set(data.rows.filter(r=>r.kind==='sample').map(r=>r.label));
  const options=['S','M','L',''].filter(s=>sizes.has(s)).map(s=>[s,s?s+' 등급':'등급 미확인']);
  select($('dose-size'),options.length?options:[['','시료 없음']],'M');
  select($('dose-metric'),doseFields.map(k=>[k,names[k]]),'mean750');
  $('dose-axis').value='mass';$('dose-channel').value='ar750';
  setDoseFilters();
}
for (const [i,k] of ['size','material','lot','duration','axis','metric','channel'].entries()){
  $('dose-'+k).onchange=()=>{
    if(!data)return;
    if(i<3)setDoseFilters(i);
    if(k==='metric'){
      const m=doseValue(k);
      if(m.endsWith('750'))$('dose-channel').value='ar750';
      if(m.endsWith('811'))$('dose-channel').value='ar811';
      if(m.startsWith('probe'))$('dose-channel').value='probe';
    }
    renderDose();
  };
}
function renderDose(){
  const opts=doseOptions(),{axis,metric,size}=opts;
  const rows=filterDoseRows(data.rows,opts), summary=summarizeDose(data.rows,opts);
  const {groups,points,warnings}=summary;
  const probeRows=rows.filter(r=>r.probeDelta!=null);
  const pu=probeRows.length&&probeRows.every(r=>r.probe_unit)?probeRows[0].probe_unit:'원단위';
  const label=names[metric].replace(/ \([^)]*\)$/,'');
  const unit=(metric==='probeDelta'?pu:metric==='probeSlope'?pu+'/s':names[metric].match(/\(([^)]*)\)$/)?.[1]||'');
  const diffUnit=unit==='%'?'%p':unit, xUnit=axis==='mass'?'mg':'mg/min';
  const blank=groups.find(g=>g.group==='blank'&&g.n);
  const samples=groups.filter(g=>g.group!=='blank'&&g.n);
  const first=samples[0],last=samples.at(-1);
  const signed=n=>(n>0?'+':'')+doseNum(n);
  $('dose-label').textContent=label;
  $('dose-badge').textContent=demo?'가상 예시':'';
  $('dose-table-label').textContent=label+' ('+unit+')';
  const unitText=unit==='%'?'%':' '+unit;
  const trend=first&&last.x>first.x?
    samples.map(g=>doseNames[g.group]+' '+doseNum(g.mean)+unitText).join(' → ')+
    '　마지막 − 첫 단계 평균 차이 '+signed(last.mean-first.mean)+' '+diffUnit:
    '서로 다른 두 단계 이상의 유효한 공급량을 입력하면 양 끝 단계의 평균 차이를 비교할 수 있습니다.';
  $('dose-status').textContent=(demo?'가상 예시 · ':'')+label+'　'+trend;
  const makeKey=g=>{
    const item=el('span'),mark=el('i');
    mark.style.backgroundColor=doseColors[g.group];
    item.append(mark,document.createTextNode(doseNames[g.group]+' '+g.total+'회'));return item;
  };
  $('dose-key').replaceChildren(...groups.map(makeKey));
  drawDosePlot($('dose-plot'),summary,{axis,metricLabel:label,unit:unit.slice(0,16),demo});
  $('dose-help').textContent=points.length?'빈 원은 회차별 값, 채운 원은 평균, 세로 막대는 ±1 SD입니다. 선은 시료의 단계별 평균을 공급량 순서로 잇습니다.':'선택한 지표에 필요한 측정 열과 주입 전·중 데이터를 확인하세요.';
  drawDoseTime($('dose-time'),rows,data.signals,doseValue('channel'),doseColors,pu);
  table($('dose-table'),['단계','평균 '+(axis==='mass'?'질량':'공급률')+' ('+xUnit+')','유효 / 전체','평균 ('+unit+')','표준편차','대조 대비 ('+diffUnit+')','최소','최대'],
    groups.map(g=>[doseNames[g.group],doseNum(g.x),g.n+' / '+g.total,doseNum(g.mean),doseNum(g.sd),
      blank&&g!==blank&&g.n?signed(g.mean-blank.mean):'—',doseNum(g.min),doseNum(g.max)]));
  $('dose-meaning').textContent='한 회차가 한 표본입니다. 대시는 결측 또는 계산 불가를 뜻합니다. '+
    (metric==='probeDelta'?'증착막 변화량은 관찰 마지막 값에서 주입 전 평균을 뺀 값입니다. 관찰 종료 시점을 맞추세요.':
    metric==='probeSlope'?'주입 중 증착막 신호의 시간당 기울기입니다.':
    ['deltaNe','deltaTe','deltaVp','deltaVf'].includes(metric)?'랑뮤어 I–V 분석에서 얻은 주입 전·중 대표값을 사용합니다.':
    metric.startsWith('mean')?'각 회차의 주입 전 평균 대비 주입 중 평균 변화율입니다.':'세부 지표 정의는 신호 분석에서 확인하세요.');
  if(probeRows.some(r=>!r.probe_unit)&&metric.startsWith('probe'))warnings.push('단위가 없는 증착막 신호가 있습니다. 센서의 단위와 교정 조건을 확인하세요.');
  $('dose-warnings').replaceChildren(...warnings.map(w=>el('li',w)));
  const pairs=new Map(points.map(p=>[p.id,p]));
  table($('dose-points'),['실험 ID','단계','질량 (mg)','공급률 (mg/min)','시간 (s)',label+' ('+unit+')','날짜','로트','D50 (µm)','RF (W)','압력 (mTorr)','Ar / O₂ (sccm)'],
    rows.map(r=>[r.id,doseNames[r.dose_group],doseNum(r.mass_mg),doseNum(60*r.mass_mg/r.duration),doseNum(r.duration),
      doseNum(pairs.get(r.id)?.y),r.date,r.lot||'—',doseNum(r.d50_um),doseNum(r.rf_w),doseNum(r.pressure_mtorr),doseNum(r.ar_sccm)+' / '+doseNum(r.o2_sccm)]));
  $('dose-out').disabled=!points.length;
  $('dose-out').onclick=()=>download((demo?'DEMO-':'')+'particle-dose-'+(size||'ungraded')+'-'+axis+'-'+metric+'.csv',
    doseCsv(summary,{metric,axis,demo,context:{...opts,unit}}));
}
refreshMode();restorePage();
