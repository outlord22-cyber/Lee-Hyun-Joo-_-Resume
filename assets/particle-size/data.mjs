/* Run-level, offline analysis. No network, persistence or external modules. */
// Optional Langmuir probe summaries. Density and temperature use relative
// changes, while potentials are signed and use absolute differences in V.
const langmuir = [
  {key:'deltaNe',before:'ne_before_m3',during:'ne_during_m3',relative:true},
  {key:'deltaTe',before:'te_before_ev',during:'te_during_ev',relative:true},
  {key:'deltaVp',before:'vp_before_v',during:'vp_during_v',relative:false},
  {key:'deltaVf',before:'vf_before_v',during:'vf_during_v',relative:false}
];
export const RUN_COLUMNS = Object.freeze([
  'run_id','date','kind','dose_group','size_class','d50_um','mass_mg','start_s','stop_s',
  'rf_w','reflected_w','pressure_mtorr','ar_sccm','o2_sccm','carrier_sccm','d10_um',
  'd90_um','size_method','material','lot','humidity_pct','probe_unit','note',
  ...langmuir.flatMap(({before,during})=>[before,during]),'data_kind'
]);
export const SIGNAL_COLUMNS = Object.freeze([
  'run_id','time_s','ar750','ar811','probe','ar763','ar751','o777','o844','data_kind'
]);
const requiredRuns = ['run_id','date','kind','dose_group','start_s','stop_s'];
const requiredSignals = ['run_id','time_s','ar750','ar811'];
const channels = SIGNAL_COLUMNS.slice(2,-1);
const extraLines = {ar763:'763',ar751:'751',o777:'777',o844:'844'};
const metaNumbers = ['d50_um','mass_mg','start_s','stop_s','rf_w','reflected_w','pressure_mtorr',
  'ar_sccm','o2_sccm','carrier_sccm','d10_um','d90_um','humidity_pct'];

function csv(columns, rows = []) {
  const cell = value => {
    const text = String(value ?? '');
    return /[",\n\r]/.test(text) ? '"' + text.replaceAll('"','""') + '"' : text;
  };
  return '\uFEFF' + [columns.join(','), ...rows.map(row => columns.map(k => cell(row[k])).join(','))].join('\r\n') + '\r\n';
}
export function templates() {
  return {runs:csv(RUN_COLUMNS), signals:csv(SIGNAL_COLUMNS)};
}

// Quoted CSV (including multiline notes), TSV and semicolon delimiters.
function* records(source, name) {
  const str = String(source ?? '').replace(/^\uFEFF/,'').trimStart();
  const first = str.split(/[\r\n]/,1)[0];
  const sep = first.includes('\t') ? '\t' : first.includes(';') ? ';' : ',';
  let fields = [], field = '', quoted = false, closed = false, start = 1, line = 1;
  for (let i = 0; i <= str.length; i++) {
    const ch = str[i] ?? '\n';
    if (quoted) {
      if (ch === '"') {
        if (str[i+1] === '"') { field += '"'; i++; }
        else { quoted = false; closed = true; }
      } else { if (ch === '\n') line++; field += ch; }
    } else if (ch === sep || ch === '\n' || ch === '\r') {
      fields.push(field.trim()); field = ''; closed = false;
      if (ch !== sep) {
        if (fields.some(Boolean)) yield {fields, line:start};
        if (ch === '\r' && str[i+1] === '\n') i++;
        fields = []; start = ++line;
      }
    } else if (ch === '"' && !field.trim() && !closed) {
      field = ''; quoted = true;
    } else {
      if (ch === '"' || (closed && !/\s/.test(ch))) throw Error(name+' '+start+'행의 따옴표를 확인하세요.');
      field += ch;
    }
  }
  if (quoted) throw Error(name+' '+start+'행에 닫히지 않은 따옴표가 있습니다.');
}

function* table(source, name, columns, required, demo, warnings) {
  let header;
  for (const {fields,line} of records(source,name)) {
    if (!header) {
      header = fields.map(v=>v.toLowerCase());
      if (header.includes('calibration') && header.includes('model') && header.includes('data_kind'))
        throw Error('시뮬레이션 CSV는 실험 학습에 사용할 수 없습니다. 실측 양식을 사용하세요.');
      if (header.some(v=>!v) || new Set(header).size !== header.length)
        throw Error(name+'의 빈 열 이름 또는 중복된 열 이름을 확인하세요.');
      const missing = required.filter(c=>!header.includes(c));
      if (missing.length) throw Error(name+'에 필요한 열이 없습니다. '+missing.join(', '));
      const ignored = header.filter(c=>!columns.includes(c));
      if (ignored.length) warnings.push(name+'에서 사용하지 않는 열 '+ignored.join(', '));
      continue;
    }
    const at = name+' '+line+'행';
    if (fields.length !== header.length) throw Error(at+'의 열 수가 제목 행과 다릅니다. 빈 칸에도 구분자를 남겨 주세요.');
    const obj = Object.create(null);
    header.forEach((key,j)=>{ obj[key]=fields[j]; });
    const mark = (obj.data_kind||'').toLowerCase();
    if (demo ? mark !== 'demo' : !['','measured'].includes(mark) || /^(?:DEMO|SIMULATED)[-_]/i.test(obj.run_id)) {
      throw Error(at+'의 예제·시뮬레이션 자료와 실측 자료는 섞을 수 없습니다. 실측 data_kind는 공란 또는 measured로 입력하세요.');
    }
    for (const k of required) if (!obj[k]) throw Error(at+'에서 '+k+' 값이 비어 있습니다.');
    if (/^[=+@-]|[\r\n\t]/.test(obj.run_id)) throw Error(at+'의 run_id는 문자나 숫자로 시작하고 줄바꿈 없이 적어 주세요.');
    yield {obj,at};
  }
  if (!header) throw Error(name+' 파일이 비어 있습니다.');
}

function number(raw, key, at) {
  const v = raw[key];
  if (!v) return null;
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(v) || !Number.isFinite(+v) || Math.abs(+v)>1e30)
    throw Error(at+'의 '+key+'에는 단위 없이 유한한 숫자를 입력하세요.');
  return +v;
}
function parseRun(obj, at) {
  const row = {id:obj.run_id,date:obj.date,kind:obj.kind.toLowerCase(),
    dose_group:obj.dose_group.toLowerCase(),label:(obj.size_class||'').toUpperCase()};
  const fail = msg => { throw Error(at+' ('+row.id+') '+msg); };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(row.date) || !Number.isFinite(Date.parse(row.date)) ||
      new Date(row.date).toISOString().slice(0,10) !== row.date) fail('date는 실제 날짜를 YYYY-MM-DD로 입력하세요.');
  if (!['sample','blank','unknown'].includes(row.kind)) fail('kind는 sample, blank, unknown 중 하나입니다.');
  if (row.kind === 'blank' ? row.dose_group !== 'blank' : !['low','medium','high'].includes(row.dose_group))
    fail('dose_group은 low, medium, high 중 하나이며 무분말 대조만 blank를 사용합니다.');
  if (row.label && (row.kind !== 'sample' || !['S','M','L'].includes(row.label)))
    fail('size_class는 sample에만 S, M, L 중 하나를 입력할 수 있습니다.');
  for (const key of ['size_method','material','lot','probe_unit','note','data_kind']) row[key] = obj[key] || '';
  for (const key of metaNumbers) {
    row[key] = number(obj,key,at);
    if (!['start_s','stop_s'].includes(key) && row[key] < 0) fail(key+' 값은 음수일 수 없습니다.');
  }
  for (const {before,during,relative} of langmuir) {
    for (const key of [before,during]) {
      row[key]=number(obj,key,at);
      if (relative && row[key]!==null && row[key]<=0) fail(key+' 값은 양수여야 합니다.');
    }
  }
  row.duration = row.stop_s-row.start_s;
  if (!(row.duration>0)) fail('stop_s가 start_s보다 커야 합니다.');
  if (row.kind === 'blank') {
    if (row.mass_mg || ['d10_um','d50_um','d90_um'].some(key=>row[key]!==null))
      fail('무분말 대조는 질량 0 또는 공란, 입경은 공란으로 두세요.');
    row.mass_mg = 0;
  } else if ((row.kind==='sample' || row.mass_mg!==null) && !(row.mass_mg>0))
    fail('분말 공급 질량 mass_mg는 양수로 입력하세요.');
  const sizes = [row.d10_um,row.d50_um,row.d90_um].filter(x=>x!==null);
  if (sizes.some((x,i)=>x<=0 || (i>0 && x<sizes[i-1]))) fail('입경은 0 < D10 ≤ D50 ≤ D90 순서로 입력하세요.');
  if (row.label && !(row.d50_um && row.size_method)) fail('학습 등급을 쓰려면 독립 측정값 d50_um과 측정법 size_method가 필요합니다.');
  if (row.kind==='unknown' && sizes.length) fail('미지 시료의 입경은 공란으로 두세요. 정답이 있으면 sample로 기록하세요.');
  if (row.humidity_pct>100) fail('humidity_pct는 0~100 범위입니다.');
  return row;
}

const mean = a => a.reduce((s,x)=>s+x,0)/a.length;
const sd = (a,m=mean(a)) => Math.sqrt(a.reduce((s,v)=>s+(v-m)**2,0)/(a.length-1));
function fit(points, fn) {
  const mid = mean(points.map(p=>p.t)), y = mean(points.map(fn));
  return points.reduce((s,p)=>s+(p.t-mid)*(fn(p)-y),0)/points.reduce((s,p)=>s+(p.t-mid)**2,0);
}
function corr(points) {
  const x=mean(points.map(p=>p.ar750)), y=mean(points.map(p=>p.probe));
  let xx=0, yy=0, xy=0;
  for (const p of points) {const a=p.ar750-x,b=p.probe-y;xx+=a*a;yy+=b*b;xy+=a*b;}
  return xx>0 && yy>0 ? Math.max(-1,Math.min(1,xy/Math.sqrt(xx*yy))) : null;
}
function onset(points,fn,threshold,start) {
  for (let i=1;i<points.length;i++) {
    const a=fn(points[i-1]), b=fn(points[i]);
    if (Math.abs(a)>threshold && Math.abs(b)>threshold && Math.sign(a)===Math.sign(b))
      return points[i-1].t-start;
  }
  return null;
}
function peak(points,fn) {
  return points.reduce((best,p)=>Math.abs(fn(p))>Math.abs(fn(best))?p:best);
}
function interpolate(left,right,t,key) {
  return left[key]+(right[key]-left[key])*(t-left.t)/(right.t-left.t);
}
function features(row, points, warnings) {
  const {start_s:start,stop_s:stop,id}=row;
  const fail = msg => { throw Error('Run '+id+' · '+msg); };
  points.sort((a,b)=>a.t-b.t);
  if (points.some((p,i)=>i && p.t===points[i-1].t)) fail('time_s가 중복됩니다. 같은 시간은 한 행으로 합치세요.');
  const before = points.filter(p=>p.t<start);
  const during = points.filter(p=>p.t>=start && p.t<stop);
  const after = points.filter(p=>p.t>=stop);
  if ([before,during,after].some(a=>a.length<3)) fail('주입 전·주입 중·종료 후 각 3개 이상의 측정값이 필요합니다. start_s, stop_s와 time_s의 기준을 확인하세요.');
  const present = new Set();
  for (const k of channels) {
    if (points.every(p=>p[k]===null)) continue;
    if (points.some(p=>p[k]===null)) fail(k+'에 결측값이 있습니다. 시간축을 맞추거나 선택 채널이면 해당 Run 전체를 비워 주세요.');
    present.add(k);
  }
  const base = k=>mean(before.map(p=>p[k]));
  const normalized = (k,b=base(k))=>p=>100*(p[k]/b-1);
  const baseline750 = base('ar750'), baseline811 = base('ar811');
  if (!(baseline750>0 && baseline811>0) || during.some(p=>p.ar811<=0)) fail('Ar 750·811의 기준 평균과 주입 중 Ar 811은 양수여야 합니다.');
  const f = normalized('ar750'), f811 = normalized('ar811');
  const fr = p=>100*((p.ar750/p.ar811)/(baseline750/baseline811)-1);
  const maxP = peak(during,f), limit = Math.max(1,3*sd(before.map(f)));
  const delay750=onset([...during,...after],f,limit,start);
  let end = after.length;
  while (end>0 && Math.abs(f(after[end-1]))<=limit) end--;
  const recovery750=delay750!==null && after.length-end>=2 ? after[end].t-stop : null;
  const initial = during.filter(p=>p.t<=start+row.duration/3);
  const knots = [{t:start,ar750:interpolate(before.at(-1),during[0],start,'ar750')},...during,
    {t:stop,ar750:interpolate(during.at(-1),after[0],stop,'ar750')}];
  let area750=0;
  for (let i=1;i<knots.length;i++) area750+=(f(knots[i-1])+f(knots[i]))*.5*(knots[i].t-knots[i-1].t);
  const values = {count:points.length,baseline750,baseline811,baselineProbe:null,
    mean750:mean(during.map(f)),mean811:mean(during.map(f811)),
    delta750:f(maxP),delta811:f811(peak(during,f811)),slope750:fit(initial.length>=2?initial:during.slice(0,2),f),
    area750,ratioChange:fr(peak(during,fr)),delay750,recovery750,peakTime750:maxP.t-start,
    fluct750:sd(during.map(f)),probeDelta:null,probeSlope:null,probeDelay:null,lag:null,probeTail:null,correlation:null};
  for (const {key,before,during,relative} of langmuir) {
    const a=row[before], b=row[during];
    values[key]=a===null || b===null ? null : relative ? 100*((b-a)/a) : b-a;
  }
  for (const [key,line] of Object.entries(extraLines)) {
    values['delta'+line] = null;
    if (!present.has(key)) continue;
    if (base(key)<=0) { warnings.push(id+'의 '+key+' 기준 평균이 0 이하라 분석에서 제외했습니다.'); continue; }
    const fn=normalized(key); values['delta'+line]=fn(peak(during,fn));
  }
  if (present.has('probe')) {
    const b=base('probe'), series=before.map(p=>p.probe);
    const threshold=Math.max(3*sd(series,b),Number.EPSILON*Math.max(1,Math.abs(b))*8);
    const probeDelay=onset([...during,...after],p=>p.probe-b,threshold,start);
    Object.assign(values,{baselineProbe:b,probeDelta:after.at(-1).probe-b,probeSlope:fit(during,p=>p.probe),
      probeDelay,lag:probeDelay===null || delay750===null ? null : probeDelay-delay750,
      probeTail:after.at(-1).probe-interpolate(during.at(-1),after[0],stop,'probe'),correlation:corr(points)});
  }
  if (Object.values(values).some(v=>v!==null && !Number.isFinite(v))) fail('신호 크기나 시간 간격을 확인하세요. 계산할 수 없는 특징값이 있습니다.');
  return Object.assign(row,values);
}

export function loadData(runsCSV,signalsCSV,{demo=false}={}) {
  const rows=[],signals=new Map(),warnings=[];
  for (const {obj,at} of table(runsCSV,'실험 조건',RUN_COLUMNS,requiredRuns,demo,warnings)) {
    const row=parseRun(obj,at);
    if (signals.has(row.id)) throw Error(at+'에서 run_id가 중복됩니다. '+row.id);
    rows.push(row); signals.set(row.id,[]);
  }
  if (!rows.length) throw Error('실험 조건 CSV에 제목 행만 있습니다. 실험을 한 행 이상 입력하세요.');
  for (const {obj,at} of table(signalsCSV,'시계열',SIGNAL_COLUMNS,requiredSignals,demo,warnings)) {
    const points=signals.get(obj.run_id);
    if (!points) throw Error(at+'의 run_id가 실험 조건에 없습니다. '+obj.run_id);
    const p={t:number(obj,'time_s',at)};
    for (const key of channels) p[key]=number(obj,key,at);
    points.push(p);
  }
  for (const row of rows) features(row,signals.get(row.id),warnings);
  const withProbe=rows.filter(r=>r.probeDelta!==null);
  if (withProbe.length<rows.length) warnings.push('증착막 프로브 신호가 없는 실험 '+(rows.length-withProbe.length)+'건은 해당 지표에서 제외합니다.');
  const incomplete=rows.filter(r=>langmuir.some(({before,during})=>(r[before]===null)!==(r[during]===null)));
  if (incomplete.length) warnings.push('랑뮤어 프로브의 주입 전·중 값이 한쪽만 있는 실험 '+incomplete.length+'건은 해당 지표의 변화를 계산하지 않습니다.');
  if (new Set(withProbe.map(r=>r.probe_unit).filter(Boolean)).size>1)
    throw Error('서로 다른 probe_unit이 섞여 있습니다. 프로브의 단위와 교정을 통일하세요.');
  if (withProbe.some(r=>!r.probe_unit)) warnings.push('일부 프로브 단위가 비어 있습니다. 같은 측정 방식과 단위인지 확인하세요.');
  if (!rows.some(r=>r.kind==='blank')) warnings.push('무분말 대조가 없습니다. 이송 가스와 밸브 영향은 별도로 확인하세요.');
  if (new Set(rows.filter(r=>r.kind==='sample').map(r=>r.material).filter(Boolean)).size>1)
    warnings.push('시료 종류가 섞여 있습니다. 재질·형상 차이를 입경 차이로 해석하지 않도록 확인하세요.');
  return {rows,signals,warnings};
}

// Synthetic illustrations only. The hidden latent response and run-level
// variability are arbitrary, not estimates for any chamber or mass/size law.
export function demoData() {
  let seed=11709;
  const random=()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296);
  const z=()=>random()+random()+random()-1.5;
  const round=v=>+v.toFixed(5);
  const runs=[], signals=[];
  function add(day,level,grade,kind) {
    const run_id='DEMO-'+String(runs.length+1).padStart(2,'0');
    const blank=kind==='blank',known=kind==='sample';
    const mass=blank?0:round([0.5,1,2][level]*(1+.08*z()));
    const d=known?round([5,10,17.5][grade]+z()):null;
    const latent=grade-1+1.04*z(), a=blank?0:(9.7-2.55*latent+z())*Math.sqrt(mass);
    const tau=5.3-1.44*latent+.92*z(), delay=1.2+.38*latent+.3*z();
    const q=blank?0:(1.55+.38*latent+.14*z())*mass;
    const rf=round(200+z()*2), pressure=round(25+.5*z());
    // Separate synthetic LP example, independent of OES signals and their PRNG.
    const jitter=Math.sin((runs.length+1)*1.7);
    const ne=5+.04*day, te=2.45+.02*day, vp=13+.1*day, vf=-2+.08*day;
    runs.push({run_id,date:'2026-01-0'+day,kind,dose_group:blank?'blank':['low','medium','high'][level],
      size_class:known?'SML'[grade]:'',d50_um:d,mass_mg:mass,start_s:8,stop_s:20,rf_w:rf,reflected_w:round(2+.2*z()),
      pressure_mtorr:pressure,ar_sccm:10,o2_sccm:2,carrier_sccm:1,d10_um:d&&round(d*.83),d90_um:d&&round(d*1.17),
      size_method:known?'DEMO (synthetic)':'',material:'Carbon Particle',lot:'DEMO',humidity_pct:40+day,
      probe_unit:'a.u.',note:'가상 예제 · 실측 아님',
      ne_before_m3:round(ne)*1e14,ne_during_m3:round(ne*(1-.04*mass+.008*jitter))*1e14,
      te_before_ev:round(te),te_during_ev:round(te+.06*mass-.02*jitter),
      vp_before_v:round(vp),vp_during_v:round(vp+.2*mass+.06*jitter),
      vf_before_v:round(vf),vf_during_v:round(vf-.12*mass+.05*jitter),data_kind:'demo'});
    for (let i=0;i<=120;i++) {
      const t=i/2, x=Math.max(0,t-8-delay), rise=1-Math.exp(-Math.min(x,12)/2.6);
      const h=rise*Math.exp(-Math.max(0,x-12)/Math.max(tau,1.5)), effect=a*h;
      const b=1000+day*6;
      const line=(scale,gain)=>round(scale*b*(1-gain*effect/100)+2*z());
      signals.push({run_id,time_s:t,ar750:line(1,1),ar811:line(.87,.69+.09*latent),
        probe:round(.08+q*(1-Math.exp(-Math.max(0,x-1.4)/9))+.008*z()),
        ar763:line(.76,.9),ar751:line(.56,.78),o777:line(.68,.72+.08*latent),o844:line(.45,.69),data_kind:'demo'});
    }
  }
  for (let day=1;day<=3;day++) {
    add(day,0,1,'blank');
    for (let level=0;level<3;level++) for (let grade=0;grade<3;grade++) add(day,level,grade,'sample');
  }
  add(4,1,1,'unknown');
  return {runs:csv(RUN_COLUMNS,runs),signals:csv(SIGNAL_COLUMNS,signals)};
}
