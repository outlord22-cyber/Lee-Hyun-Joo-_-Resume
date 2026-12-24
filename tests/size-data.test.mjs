import test from 'node:test';
import assert from 'node:assert/strict';
import {loadData,templates,demoData} from '../assets/particle-size/data.mjs';

const labels = 'run_id,date,kind,dose_group,start_s,stop_s,mass_mg,size_class,d50_um,size_method,probe_unit,note';
const sample = 'A,2026-12-01,sample,low,0,6,0.2,S,5.2,SEM,a.u.,"two, lines\nwith ""quote"""';
const runs = labels+'\n'+sample;
const intensity = [100,100,100,100,110,120,110,100,90,95,100,100,100];
function data(oes=intensity) {
  return ['run_id,time_s,ar750,ar811,probe', ...oes.map((v,i)=>['A',i-3,v,200,Math.max(0,i-4)].join(','))].join('\n');
}
const near=(actual, expected)=>assert.ok(Math.abs(actual-expected)<1e-9,actual+' ≠ '+expected);

test('The time origin can be zero and the baseline can precede it. Signed, normalized changes preserve units.',()=>{
  const {rows:[a],signals}=loadData(runs,data());
  assert.equal(a.note,'two, lines\nwith "quote"');
  assert.equal(signals.get('A')[0].t,-3);
  near(a.delta750,20); near(a.ratioChange,20); near(a.delta811,0);
  near(a.slope750,10); near(a.area750,27.5);
  assert.equal(a.peakTime750,2); assert.equal(a.delay750,1); assert.equal(a.recovery750,1);
  assert.equal(a.probeDelay,2); assert.equal(a.lag,1); near(a.probeDelta,8); near(a.probeTail,3);
});

test('Unresolved and absent responses give null times rather than artificial recovery or zero delay.',()=>{
  const [a]=loadData(runs,data(intensity.map((v,i)=>i>=10?80:v))).rows;
  assert.equal(a.recovery750,null);
  const [b]=loadData(runs,data(intensity.map(()=>100))).rows;
  assert.equal(b.delay750,null); assert.equal(b.recovery750,null); assert.equal(b.lag,null);
  assert.equal(b.correlation,null);
});

test('OES-only data, no grade and off-grid injections work, with BOM, reordered timestamps and TSV.',()=>{
  const unlabeled='\uFEFFrun_id,date,kind,dose_group,start_s,stop_s,mass_mg\r\nA,2026-11-01,sample,medium,0.5,5.5,1';
  const signal=['run_id\ttime_s\tar750\tar811', ...intensity.map((v,i)=>['A',i-3,200-v,100].join('\t')).reverse()].join('\r\n');
  const out=loadData(unlabeled,signal);
  const [a]=out.rows;
  assert.equal(a.label,''); assert.equal(a.probeDelta,null); assert.equal(a.delta763,null);
  near(a.delta750,-20);
  near(a.area750,-29.375);
  near(a.recovery750,1.5);
  assert.ok(out.warnings.length); assert.equal(out.signals.get('A')[0].t,-3);
});

test('Unknown and blank rows cannot carry labels, and training requires independent size measurements.',()=>{
  for(const [replaced,rule] of [
    [runs.replace(',sample,',',unknown,'),/size_class/],
    [runs.replace('sample,low','blank,blank'),/size_class/],
    [runs.replace('5.2,SEM','5.2,'),/size_method/],
    [runs.replace('5.2,SEM',',SEM'),/d50_um/],
    [runs.replace('S,5.2','S,-1'),/d50_um/],
    [runs.replace('12-01','02-30'),/YYYY-MM-DD/],
    [runs.replace('0.2,S',',S'),/mass_mg/],
    [runs+'\n'+sample,/중복/]
  ]) assert.throws(()=>loadData(replaced,data()),rule);
});

test('Cross-file errors, duplicated timestamps, incomplete optional channels or insufficient measurements fail closed.',()=>{
  assert.throws(()=>loadData(runs,data().replace('A,-3','B,-3')),/run_id/);
  assert.throws(()=>loadData(runs,data().replace('A,-3','A,-2')),/time_s/);
  assert.throws(()=>loadData(runs,data().replace('200,0','200,')),/probe/);
  assert.throws(()=>loadData(runs,data().replace('100,200','NaN,200')),/ar750/);
  assert.throws(()=>loadData(runs,data(intensity.slice(0,10))),/3개/);
  assert.throws(()=>loadData(runs,data(intensity.map((v,i)=>i<3?0:v))),/양수/);
});

test('An empty template and the simulation export cannot accidentally become training data.',()=>{
  const t=templates(),demo=demoData();
  assert.throws(()=>loadData(t.runs,t.signals),/제목 행/);
  assert.throws(()=>loadData(demo.runs,demo.signals),/예제/);
  assert.throws(()=>loadData(runs,demo.signals),/예제/);
  assert.throws(()=>loadData(runs,'data_kind,calibration,model\nconcept_simulation,uncalibrated,x'),/시뮬레이션/);
  const {rows,signals}=loadData(demo.runs,demo.signals,{demo:true});
  assert.equal(signals.size,31); assert.equal(rows.filter(r=>r.kind==='blank').length,3);
  assert.equal(rows.filter(r=>r.kind==='unknown').length,1);
  assert.equal(new Set(rows.filter(r=>r.label).map(r=>[r.date,r.dose_group,r.label].join('/'))).size,27);
});

const lpColumns=['ne_before_m3','ne_during_m3','te_before_ev','te_during_ev',
  'vp_before_v','vp_during_v','vf_before_v','vf_during_v'];
const lpRuns=values=>labels+','+lpColumns.join(',')+'\n'+sample+','+values.join(',');
const lpFeatures=['deltaNe','deltaTe','deltaVp','deltaVf'];

test('Legacy CSV returns signed during-sample means, excluding stop, with no implicit Langmuir values',()=>{
  const signals=['run_id,time_s,ar750,ar811', ...intensity.map((v,i)=>
    ['A',i-3,v,200-(v-100)*2].join(','))].join('\n');
  const [row]=loadData(runs,signals).rows;
  near(row.mean750,5);
  near(row.mean811,-5);
  for (const k of [...lpColumns,...lpFeatures]) assert.equal(row[k],null);
});

test('Langmuir values are optional pairs, ne and Te in percent, signed Vp and Vf differences in V',()=>{
  const input=lpRuns(['5e14','4e14',2,2.5,-4,0,0,-1.5]);
  const {rows:[row],warnings}=loadData(input,data());
  near(row.deltaNe,-20); near(row.deltaTe,25); near(row.deltaVp,4); near(row.deltaVf,-1.5);
  assert.ok(!warnings.some(s=>s.includes('랑뮤어')));
  const partial=loadData(lpRuns(['5e14','',null,2.5,-1,null,0,0]),data());
  const [p]=partial.rows;
  assert.equal(p.deltaNe,null); assert.equal(p.deltaTe,null); assert.equal(p.deltaVp,null);
  assert.equal(p.deltaVf,0);
  assert.ok(partial.warnings.some(s=>s.includes('랑뮤어')));
});

test('Each nonempty density or temperature must be positive even when its partner is missing',()=>{
  for (const k of lpColumns.slice(0,4)) {
    for (const value of [0,-1]) {
      const input=labels+','+k+'\n'+sample+','+value;
      assert.throws(()=>loadData(input,data()),new RegExp(k+'.*양수'));
    }
  }
});

test('Template and deterministic demo expose all paired Langmuir measurements including controls',()=>{
  assert.ok(templates().runs.trimEnd().endsWith(lpColumns.join(',')+',data_kind'));
  const demo=demoData();
  assert.deepEqual(demo,demoData());
  const {rows}=loadData(demo.runs,demo.signals,{demo:true});
  for (const k of [...lpColumns,...lpFeatures,'mean750','mean811'])
    assert.ok(rows.every(r=>Number.isFinite(r[k])),k);
});
