import test from 'node:test';
import assert from 'node:assert/strict';
import {CLASSES, evaluateModels, predictRun} from '../assets/particle-size/model.mjs';

function runs() {
  const samples = [];
  for (let day = 0; day < 3; day++) {
    for (const [i, label] of CLASSES.entries()) {
      const dose = (day + i) % 3;
      samples.push({
        id:'r' + day + i, kind:'sample', label, date:'2027-01-0' + (day + 1),
        dose_group:['low', 'medium', 'high'][dose], mass_mg:dose + 1,
        delta750:i * 20 + day / 10, delta811:i * 3 + day / 50,
        probeDelta: 50 - 12 * i + day / 10, recovery750:null,
      });
    }
  }
  return samples;
}
const mystery = {id:'t', kind:'unknown', label:'', delta750:20.1, delta811:3.02, probeDelta:38.1};
const channel = (results, id) => results.models.find(m => m.id === id);

test('date and dose holdouts count one result per independent run, no blanks or unknowns', () => {
  for (const key of ['date', 'dose_group']) {
    const rows = [...runs(), {...mystery, label:'L'}, {...mystery, id:'blk', kind:'blank', label:'S'}];
    const result = evaluateModels(rows, key);
    for (const m of result.models) {
      assert.ok(m.available, m.reason);
      assert.equal(m.n, 9);
      assert.equal(m.folds, 3);
      assert.equal(new Set(m.predictions.map(p => p.id)).size, 9);
      for (const p of m.predictions) assert.equal(p.group, rows.find(row => row.id === p.id)[key]);
      if (m.id !== 'process') {
        assert.equal(m.macroF1, 1);
        assert.deepEqual(m.matrix, [[3,0,0],[0,3,0],[0,0,3]]);
        assert.ok(Math.abs(m.importance.reduce((s, v) => s + v.value, 0) - 1) < 1e-10);
      }
    }
    assert.ok(channel(result, 'process').accuracy < 0.5);
  }
});

test('an entire day with a unique label cannot be used to evaluate that label', () => {
  const rows = runs().map(row => ({...row, date:'2027-03-0' + (CLASSES.indexOf(row.label) + 1)}));
  assert.equal(channel(evaluateModels(rows), 'oes').available, false);
  assert.ok(channel(evaluateModels(rows, 'dose_group'), 'oes').available);
  assert.ok(evaluateModels([]).models.every(m => !m.available && m.accuracy === null));
  assert.ok(evaluateModels([...rows, rows[0]], 'dose_group').models.every(m => !m.available));
});

test('omitting the probe leaves OES usable and SEM-only variation cannot train a model', () => {
  const rows = runs().map(r => ({...r, probeDelta:null, mass_mg:null, d50_um:50 * r.delta750}));
  const available = evaluateModels(rows).models.filter(m => m.available).map(m => m.id);
  assert.deepEqual(available, ['oes']);
  assert.ok(evaluateModels(rows.map(r => ({...r, delta750:1, delta811:1}))).models.every(m => !m.available));
  const target = {...mystery, delta750:undefined};
  assert.ok(predictRun(rows, 'oes', target).abstain);
});

test('no held-out-day cross-talk in scaling, optional feature selection or vote', () => {
  const rows = runs().map((r,i) => ({...r, recovery750:i * 3 + 1}));
  const before = channel(evaluateModels(rows), 'oes').predictions[0];
  rows[1].delta750 = 1e6;
  rows[1].recovery750 = null;
  const after = channel(evaluateModels(rows), 'oes').predictions[0];
  assert.deepEqual(after, before);
});

test('probe-only comparison cannot use the OES-derived lag or cross-channel correlation', () => {
  const rows = runs().map(r => ({...r, lag:r.delta750, correlation:r.delta750 / 100, probeDelta:1}));
  const result = evaluateModels(rows);
  assert.equal(channel(result, 'probe').available, false);
  assert.ok(channel(result, 'combined').importance.some(item => item.key === 'lag'));
});

test('unknown matching a labeled sample is classified but reused IDs and extreme extrapolations are withheld', () => {
  const rows = runs();
  const result = predictRun([...rows, mystery], 'combined', mystery);
  assert.equal(result.abstain, false);
  assert.equal(result.predicted, 'M');
  assert.equal(result.neighbors[0].id, 'r11');
  assert.equal(result.scores.S + result.scores.M + result.scores.L, 1);
  assert.ok(predictRun(rows, 'combined', {...mystery, id:'r01'}).abstain);
  assert.ok(predictRun(rows, 'combined', {...mystery, label:'L'}).abstain);
  assert.ok(predictRun(rows, 'combined', {...mystery, delta811:1300}).abstain);
});

test('contradictory exact ties abstain and remain order independent', () => {
  const rows = runs().map(r => ({...r, delta750:r.mass_mg, delta811:r.mass_mg * 2}));
  const target = {...mystery, delta750:2, delta811:4};
  const prediction = predictRun(rows, 'oes', target);
  assert.ok(prediction.abstain);
  assert.equal(prediction.predicted, undefined);
  assert.deepEqual(prediction, predictRun(rows.reverse(), 'oes', target));
});
