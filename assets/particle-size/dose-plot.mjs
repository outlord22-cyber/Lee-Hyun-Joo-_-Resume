const colors={blank:'#64748b',low:'#23775f',medium:'#336caa',high:'#ad5928'};
const names={blank:'무분말 대조',low:'저공급',medium:'중공급',high:'고공급'};
const finite=Number.isFinite;

function svg(parent,tag,attrs,text) {
  const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for (const [k,v] of Object.entries(attrs)) el.setAttribute(k,String(v));
  if (text!==undefined) el.textContent=text;
  parent.append(el);
  return el;
}
function fmt(v) {
  if (!v) return '0';
  const rounded=Number(v.toPrecision(5));
  return (Math.abs(rounded)<.001 || Math.abs(rounded)>=1e5
    ? rounded.toExponential().replace('e+','e') : String(rounded)).replace(/^-/,'−');
}
function ticks(lo,hi,count) {
  const gap=(hi-lo)/count, scale=10**Math.floor(Math.log10(gap));
  const step=([1,2,2.5,5,10].find(k=>k*scale>=gap)||10)*scale;
  if (!finite(step) || step<=0) return [0];
  const first=Math.ceil(lo/step-1e-9), last=Math.floor(hi/step+1e-9);
  return Array.from({length:last-first+1},(_,i)=>(first+i)*step);
}

export function drawDosePlot(container,summary,{axis='mass',metricLabel,unit='',demo=false}) {
  container.replaceChildren();
  const {points,groups}=summary;
  const w=Math.max(240,container.clientWidth||360);
  const h=w<400?258:w<720?288:318;
  const rate=axis==='rate', xUnit=rate?'mg/min':'mg';
  const xLabel=(rate?'평균 공급률':'총 공급량')+' ('+xUnit+')';
  const yLabel=metricLabel+(unit?' ('+unit+')':'');
  const title=(demo?'가상 예시':'실측')+' · '+xLabel+'에 따른 '+yLabel+' · 실험 '+points.length+'건';
  const plot=svg(container,'svg',{width:'100%',height:h,viewBox:'0 0 '+w+' '+h,display:'block',
    role:'img','aria-label':title,'font-family':'inherit','font-size':12,fill:'#465e57'});
  svg(plot,'title',{},title);
  const label=(x,y,text,anchor='middle')=>svg(plot,'text',{x,y,'text-anchor':anchor},text);
  if (!points.length) {
    plot.setAttribute('viewBox','0 0 '+w+' 72');
    plot.setAttribute('height','72');
    label(w/2,39,'이 지표에 유효한 측정값이 없습니다.');
    return;
  }
  const valid=groups.filter(g=>finite(g.mean)).sort((a,b)=>a.x-b.x);
  svg(plot,'desc',{},valid.map(g=>names[g.group]+' 평균 '+fmt(g.mean)+' '+unit+
    (finite(g.sd)?', 표준편차 '+fmt(g.sd):'')+', '+g.n+'건').join('. '));
  let lo=0, hi=0, maxX=0;
  for (const p of points) {
    maxX=Math.max(maxX,p.x);
    lo=Math.min(lo,p.y);
    hi=Math.max(hi,p.y);
  }
  for (const g of valid) {
    lo=Math.min(lo,g.mean-(g.sd??0));
    hi=Math.max(hi,g.mean+(g.sd??0));
  }
  // Leave room for whisker caps, including when the entire response is zero.
  const margin=(hi-lo)*.09 || 1;
  const minY=lo-margin, maxY=hi+margin;
  const yt=ticks(minY,maxY,6);
  const top=31, bottom=h-52, left=Math.max(38,...yt.map(t=>fmt(t).length*8+15)), right=w-20;
  const endX=maxX*1.055 || 1;
  const x=v=>left+v/endX*(right-left);
  const y=v=>bottom-(v-minY)/(maxY-minY)*(bottom-top);
  const line=(x1,y1,x2,y2,stroke,extra={})=>svg(plot,'line',{x1,y1,x2,y2,stroke,...extra});
  const xt=maxX ? ticks(0,endX,Math.max(3,Math.min(10,Math.floor((right-left)/58)))) : [0];
  label(2,16,unit?'측정 지표 ('+unit+')':'측정 지표','start');
  label((left+right)/2,h-6,xLabel);
  let prior=-Infinity;
  for (const t of xt) {
    const s=fmt(t), half=s.length*4, mid=Math.min(x(t),w-half-2);
    if (mid-half<prior+6) continue;
    prior=mid+half;
    if (t) line(x(t),top,x(t),bottom,'#edf2f0');
    line(x(t),bottom,x(t),bottom+4,'#9db3a6');
    label(mid,bottom+20,s);
  }
  for (const t of yt) {
    if (t===0) line(left,y(t),right,y(t),'#829990',{'stroke-dasharray':'5 4','stroke-width':1.2});
    else line(left,y(t),right,y(t),'#dfe8e3');
    label(left-12,y(t)+4,fmt(t),'end');
  }
  line(left,top,left,bottom,'#afc0b6');
  line(left,bottom,right,bottom,'#afc0b6');

  const samples=valid.filter(g=>g.group!=='blank');
  if (samples.length>1) svg(plot,'polyline',{
    points:samples.map(g=>x(g.x)+','+y(g.mean)).join(' '),
    stroke:'#a2b9b1','stroke-width':1.8,'stroke-linejoin':'round',fill:'none'});
  for (const g of valid) {
    if (!finite(g.sd)) continue;
    const cx=x(g.x), a=y(g.mean+g.sd), b=y(g.mean-g.sd);
    svg(plot,'path',{d:'M'+cx+' '+a+'V'+b+'M'+(cx-6)+' '+a+'h12M'+(cx-6)+' '+b+'h12',
      fill:'none',stroke:colors[g.group],'stroke-width':1.6,'stroke-linecap':'round'});
  }
  for (const p of points) {
    const color=colors[p.group];
    const detail=[p.id,names[p.group],fmt(p.x)+' '+xUnit,metricLabel+' '+fmt(p.y)+' '+unit].join(' · ');
    const dot=svg(plot,'circle',{cx:x(p.x),cy:y(p.y),r:4.1,fill:color,'fill-opacity':.12,
      stroke:color,'stroke-width':1.5,'stroke-opacity':.86,cursor:'help','aria-label':detail});
    svg(dot,'title',{},detail);
  }
  // Keep underlying run tooltips reachable when a mean coincides with a run.
  for (const g of valid) svg(plot,'circle',{cx:x(g.x),cy:y(g.mean),r:5.3,
    fill:colors[g.group],stroke:'#fff','stroke-width':1.7,'pointer-events':'none'});
}
