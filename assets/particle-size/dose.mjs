// A single run contributes at most one point. Blanks are independent controls.
const levels = ['blank','low','medium','high'];
const average = values => values.reduce((sum,v)=>sum+v,0) / values.length;
const varies = (rows,key) => new Set(rows.map(r=>r[key])).size>1;

export function filterDoseRows(rows,{size='M',material=null,lot=null,duration=null}={}) {
  return rows.filter(row=>{
    const blank=row.kind==='blank';
    if (!blank && (row.kind!=='sample' || row.label!==size)) return false;
    if (duration!==null && row.duration!==duration) return false;
    const matches = (value,filter) => filter===null || value===filter || (blank && !value);
    if (!matches(row.material,material) || !matches(row.lot,lot)) return false;
    return true;
  });
}

export function summarizeDose(rows, {
  metric='mean750', axis='mass', size='M', material=null, lot=null, duration=null
}={}) {
  if (!['mass','rate'].includes(axis)) throw Error('공급량 또는 공급률을 선택하세요.');
  if (!['S','M','L',''].includes(size)) throw Error('입경 등급을 확인하세요.');
  const points=[], groups=[], warnings=[];
  const byLevel = new Map(levels.map(level=>[level,[]]));
  const selected=[];
  let invalidX=0;
  for (const row of filterDoseRows(rows,{size,material,lot,duration})) {
    const blank=row.kind==='blank';
    const group=blank ? 'blank' : row.dose_group;
    if (!blank && (!byLevel.has(group) || group==='blank')) continue;
    const mass=blank ? 0 : row.mass_mg;
    const x=axis==='mass' ? mass : 60*mass/row.duration;
    if (!Number.isFinite(mass) || (!blank && mass<=0) || !Number.isFinite(x) ||
        (axis==='rate' && !(Number.isFinite(row.duration) && row.duration>0))) {
      invalidX++;
      continue;
    }
    selected.push(row);
    const y=Number.isFinite(row[metric]) ? row[metric] : null;
    const point={id:row.id,x,y,group,kind:row.kind};
    byLevel.get(group).push(point);
    if (y!==null) points.push(point);
  }

  let lastMax=-Infinity, overlap=false;
  for (const [group,all] of byLevel) {
    if (!all.length) continue;
    const xs=all.map(p=>p.x);
    if (Math.min(...xs)<=lastMax) overlap=true;
    lastMax=Math.max(...xs);
    const pairs=all.filter(p=>p.y!==null);
    const ys=pairs.map(p=>p.y), n=pairs.length;
    // Keep a group with no readings visible in the table, never as a zero point.
    const x=average(n ? pairs.map(p=>p.x) : xs);
    const mean=n ? average(ys) : null;
    const sd=n>1 ? Math.sqrt(ys.reduce((s,y)=>s+(y-mean)**2,0)/(n-1)) : null;
    groups.push({group,n,total:all.length,x,mean,sd,min:n ? Math.min(...ys) : null,max:n ? Math.max(...ys) : null});
  }
  groups.sort((a,b)=>a.x-b.x);
  points.sort((a,b)=>a.x-b.x);

  const samples=selected.filter(r=>r.kind==='sample');
  if (invalidX) warnings.push('공급량 또는 주입 시간을 확인할 수 없는 실험 '+invalidX+'건을 제외했습니다.');
  if (!samples.length) warnings.push('선택한 조건의 시료 실험이 없습니다.');
  else if (!size) warnings.push('입경 등급이 없는 시료끼리 비교합니다. 입경이 같은지 별도로 확인하세요.');
  if (!groups.some(g=>g.group==='blank' && g.n)) warnings.push('이 지표에 유효한 무분말 대조가 없습니다. 이송 가스와 밸브 영향을 별도로 확인하세요.');
  if (groups.filter(g=>g.group!=='blank' && g.n).length<2)
    warnings.push('추세를 비교하려면 측정값이 있는 시료 공급 단계가 두 개 이상 필요합니다.');
  if (varies(selected,'duration')) warnings.push('주입 시간이 다릅니다. 같은 주입 시간의 실험을 선택해 비교하세요.');
  if (varies(samples,'material')) warnings.push('시료 재질이 다르거나 일부 미기재입니다. 동일 재질로 비교하세요.');
  if (varies(samples,'lot')) warnings.push('시료 로트가 다르거나 일부 미기재입니다. 동일 로트로 비교하세요.');
  if (overlap) warnings.push('공급 단계별 '+(axis==='rate' ? '공급률' : '질량')+' 범위가 겹치거나 순서가 바뀝니다. 실제 수치와 단계 설정을 확인하세요.');
  if (selected.length>points.length) warnings.push('이 지표가 없는 실험 '+(selected.length-points.length)+'건은 평균과 표준편차 계산에서 제외했습니다.');
  if (groups.some(g=>g.n===1)) warnings.push('유효한 실험이 1건인 단계는 표준편차를 계산할 수 없습니다.');
  return {points,groups,warnings};
}

function cell(value) {
  if (typeof value==='number') return Number.isFinite(value) ? String(value) : '';
  let s=String(value ?? '');
  if (/^\s*[=+@-]|^[\t\r\n]/.test(s)) s="'"+s;
  return /[",\n\r]/.test(s) ? '"'+s.replaceAll('"','""')+'"' : s;
}
export function doseCsv(summary,{metric='mean750',axis='mass',demo=false,context=null}={}) {
  const optional=context?['size_class','material','lot','duration_s','y_unit','delta_vs_blank']:[];
  const baseline=summary.groups.find(g=>g.group==='blank')?.mean;
  const lines=[['data_kind,dose_group,axis,x_unit,x_mean,metric,n,total,mean,sd,min,max',...optional].join(',')];
  for (const g of summary.groups) {
    lines.push([demo ? 'demo' : 'measured',g.group,axis,axis==='rate' ? 'mg/min' : 'mg',g.x,
      metric,g.n,g.total,g.mean,g.sd,g.min,g.max,...(context?[context.size||'ungraded',context.material??'all',context.lot??'all',
      context.duration??'all',context.unit,g.group!=='blank' && baseline!=null && g.n ? g.mean-baseline:null]:[])].map(cell).join(','));
  }
  return '\uFEFF'+lines.join('\r\n')+'\r\n';
}
