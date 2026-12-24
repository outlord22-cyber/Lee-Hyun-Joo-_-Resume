import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeDose,doseCsv} from '../assets/particle-size/dose.mjs';
import {demoData,loadData} from '../assets/particle-size/data.mjs';

const sample=(id,mass_mg,mean750,extra={})=>({
  id,kind:'sample',label:'M',dose_group:'low',mass_mg,mean750,
  material:'carbon',lot:'A',duration:30,...extra
});
const blank=sample('control',0,0,{kind:'blank',label:'',dose_group:'blank',material:'',lot:''});

test('paired means, sample SD, actual zero and a fully missing metric group',()=>{
  const rows=[sample('a',2,0),sample('b',4,-4),sample('c',5,null),
    sample('d',6,undefined,{dose_group:'medium'}),sample('e',7,NaN,{dose_group:'medium'}),
    sample('f',9,2,{dose_group:'high'}),blank];
  const result=summarizeDose(rows);
  assert.deepEqual(result.points.map(p=>p.id),['control','a','b','f']);
  assert.deepEqual(result.groups,[
    {group:'blank',x:0,n:1,total:1,mean:0,sd:null,min:0,max:0},
    {group:'low',x:3,n:2,total:3,mean:-2,sd:Math.sqrt(8),min:-4,max:0},
    {group:'medium',x:6.5,n:0,total:2,mean:null,sd:null,min:null,max:null},
    {group:'high',x:9,n:1,total:1,mean:2,sd:null,min:2,max:2}
  ]);
  assert.match(result.warnings.join(' '),/3건/);
  assert.equal(rows[0].id,'a');
});

test('unlabeled, known and unknown samples remain distinct; optional filters preserve compatible controls',()=>{
  const rows=[blank,{...blank,id:'other',lot:'B'},{...blank,id:'material',material:'graphite'},
    {...blank,id:'time',duration:15},sample('u',1,8,{kind:'unknown',label:''}),
    sample('no-label',1,7,{label:''}),sample('other-size',2,9,{label:'L'}),
    sample('no-lot',1,1,{lot:''}),sample('match',1,2),sample('short',1,2,{duration:15})];
  const options={lot:'A',material:'carbon',duration:30};
  for (const [size,expected] of [['M','match'],['L','other-size'],['','no-label']]) {
    const result=summarizeDose(rows,{...options,size});
    assert.deepEqual(result.points.map(p=>p.id),['control',expected]);
    if (!size) assert.match(result.warnings.join(' '),/입경/);
  }
  assert.deepEqual(summarizeDose(rows,{...options,size:'S'}).points.map(p=>p.id),['control']);
});

test('rate uses each run duration before ordering, arbitrary metrics and relevant warnings',()=>{
  const rows=[sample('a',1,5,{duration:5,deltaTe:-1}),
    sample('b',2,7,{duration:60,deltaTe:1,lot:'B',material:'graphite',dose_group:'high'})];
  const result=summarizeDose(rows,{axis:'rate',metric:'deltaTe'});
  assert.deepEqual(result.points,[
    {id:'b',x:2,y:1,group:'high',kind:'sample'},
    {id:'a',x:12,y:-1,group:'low',kind:'sample'}
  ]);
  assert.deepEqual(result.groups.map(g=>g.x),[2,12]);
  for(const pattern of [/무분말/,/시간/,/재질/,/로트/,/순서/,/표준편차/])
    assert.match(result.warnings.join(' '),pattern);
});

test('CSV includes provenance, unit, numeric negative values and blank cells; guards formula strings',()=>{
  const result=summarizeDose([sample('a',1,-4)],{axis:'rate'});
  const csv=doseCsv(result,{metric:'mean750',axis:'rate',demo:true});
  assert.ok(csv.startsWith('\uFEFFdata_kind,'));
  assert.ok(csv.endsWith('\r\ndemo,low,rate,mg/min,2,mean750,1,1,-4,,-4,-4\r\n'));
  const measured=doseCsv(result,{metric:'=SUM(1,2)'});
  assert.ok(measured.includes('measured,low,mass,mg,2,"\'=SUM(1,2)",'));
});

test('loads parsed demo data without pooling other sizes or the mystery sample',()=>{
  const d=demoData();
  const {rows}=loadData(d.runs,d.signals,{demo:true});
  for (const size of ['S','M','L']) {
    const result=summarizeDose(rows,{size,metric:'delta750'});
    assert.equal(result.points.length,12);
    assert.deepEqual(result.groups.map(g=>[g.group,g.n]),[['blank',3],['low',3],['medium',3],['high',3]]);
  }
});

test('contextual exports keep the selected lot, size, response unit and difference from the blank',()=>{
  const summary=summarizeDose([{...blank,mean750:1},sample('a',1,-4)]);
  const s=doseCsv(summary,{context:{size:'M',material:'Carbon Particle',lot:'=2+2',duration:30,unit:'%'}});
  assert.ok(s.includes('duration_s,y_unit,delta_vs_blank'));
  assert.ok(s.includes(",M,Carbon Particle,'=2+2,30,%,-5"));
});
