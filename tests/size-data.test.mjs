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
