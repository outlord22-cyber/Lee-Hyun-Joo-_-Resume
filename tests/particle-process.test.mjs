import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULTS, simulateScenario, sampleAt, simulationCsv,
} from '../assets/particle-process/particle-model.mjs';

function close(actual, expected, tolerance = 1e-10, message = '') {
  assert.ok(Math.abs(actual - expected) <= tolerance,
    `${message} expected ${expected}, got ${actual}`);
}

test('a zero-dose blank stays at its baseline for the full 0..60 s window', () => {
  const blank = simulateScenario({ dose: 0 });
  assert.equal(blank.samples[0].t, 0);
  assert.equal(blank.samples.at(-1).t, 60);
  assert.equal(blank.samples.length, 601);
  for (const point of blank.samples) {
    for (const key of ['command', 'feed', 'inventory', 'probeRate', 'probeActual', 'probeAccum', 'injected', 'exhausted', 'wall']) {
      assert.equal(point[key], 0, `${key} at ${point.t}`);
    }
    assert.equal(point.oes750, 1);
    assert.equal(point.oes811, 1);
  }
  assert.deepEqual(blank.summary, {
    totalInjected: 0, maxInventory: 0, peakOes750Deviation: 0,
    peakOes811Deviation: 0, finalProbeAccum: 0, maxBudgetError: 0,
  });
});

test('off-grid transport/pulse boundaries give the analytic injected amount and inventory', () => {
  const options = { dose: 1.3, pulse: 7.37, delay: 1.27, tau: 4.6, step: 0.7 };
  const result = simulateScenario(options);
  const start = result.params.injectionStart + options.delay;
  const end = start + options.pulse;
  const atEnd = sampleAt(result, end);
  close(result.summary.totalInjected, options.dose * options.pulse);
  const peak = options.dose * options.tau * (1 - Math.exp(-options.pulse / options.tau));
  close(atEnd.inventory, peak);
  close(result.summary.maxInventory, peak);
  close(result.samples.at(-1).inventory, peak * Math.exp(-(60 - end) / options.tau));
  assert.equal(sampleAt(result, start - 0.0001).feed, 0);
  assert.equal(sampleAt(result, start).feed, options.dose);
  assert.equal(sampleAt(result, end).feed, 0);
  assert.equal(sampleAt(result, start - 0.0001).phase, 'baseline');
  assert.equal(sampleAt(result, start).phase, 'injection');
  assert.equal(sampleAt(result, end).phase, 'recovery');
});

test('each sample conserves arrived material across inventory, probe, walls and exhaust', () => {
  const result = simulateScenario({ dose: 2.8, pulse: 23.17, tau: 11.3, delay: 2.31, step: 0.37 });
  for (const point of result.samples) {
    close(point.injected, point.inventory + point.probeActual + point.wall + point.exhausted,
      2e-11, `mass budget at ${point.t}`);
    for (const field of ['inventory', 'probeRate', 'probeActual', 'probeAccum', 'injected', 'exhausted', 'wall']) {
      assert.ok(point[field] >= 0, `${field} must not be negative`);
    }
  }
  assert.ok(result.summary.maxBudgetError < 2e-11);
});

test('doubling dose doubles physical inventories and deposition, not the saturating OES mapping', () => {
  const low = simulateScenario({ dose: 1.2, pulse: 9.17, delay: 0.43 });
  const high = simulateScenario({ dose: 2.4, pulse: 9.17, delay: 0.43 });
  assert.equal(high.samples.length, low.samples.length);
  for (let i = 0; i < low.samples.length; i += 1) {
    for (const field of ['inventory', 'probeActual', 'probeAccum', 'injected', 'exhausted', 'wall']) {
      close(high.samples[i][field], 2 * low.samples[i][field], 2e-11, field);
    }
  }
  close(high.summary.totalInjected, 2 * low.summary.totalInjected);
  close(high.summary.maxInventory, 2 * low.summary.maxInventory);
  const lowResponse = Math.abs(low.summary.peakOes750Deviation);
  const highResponse = Math.abs(high.summary.peakOes750Deviation);
  assert.ok(highResponse > lowResponse && highResponse < 2 * lowResponse);
});

test('physical deposition and its lagged reading keep accumulating after OFF and approach a plateau', () => {
  const result = simulateScenario({ tau: 2, pulse: 3, delay: 0, probeLag: 2 });
  let previous = result.samples[0];
  for (const point of result.samples.slice(1)) {
    assert.ok(point.probeActual >= previous.probeActual);
    assert.ok(point.probeAccum >= previous.probeAccum);
    assert.ok(point.probeAccum <= point.probeActual + 1e-12);
    previous = point;
  }
  const off = sampleAt(result, 11);
  const after = sampleAt(result, 15);
  assert.equal(after.feed, 0);
  assert.ok(after.inventory < off.inventory);
  assert.ok(after.probeActual > off.probeActual);
  assert.ok(after.probeAccum > off.probeAccum);
  close(sampleAt(result, 60).probeAccum, sampleAt(result, 55).probeAccum, 2e-8);
  close(result.summary.finalProbeAccum, 3 * DEFAULTS.probeFraction, 2e-9);
});

test('the exact cumulative probe response is stable at equal time constants and does not depend on display step', () => {
  for (const probeLag of [0, 6, 6 + 1e-10, 2, 20, 1e-12]) {
    const settings = { dose: 2, tau: 6, pulse: 13.173, delay: 1.271, probeLag };
    const fine = simulateScenario({ ...settings, step: 0.01 });
    const coarse = simulateScenario({ ...settings, step: 0.91 });
    close(fine.samples.at(-1).inventory, coarse.samples.at(-1).inventory, 2e-11);
    close(fine.samples.at(-1).probeActual, coarse.samples.at(-1).probeActual, 2e-11);
    close(fine.summary.finalProbeAccum, coarse.summary.finalProbeAccum, 2e-11);
    if (probeLag === 0) {
      for (const point of fine.samples) assert.equal(point.probeAccum, point.probeActual);
    }
  }
});

test('all OES sign cases stay within their stated illustrative bounds', () => {
  const expectations = {
    decrease: { signs: [-1, -1], bounds: [[0.75, 1], [0.84, 1]] },
    increase: { signs: [1, 1], bounds: [[1, 1.22], [1, 1.13]] },
    mixed: { signs: [1, -1], bounds: [[1, 1.18], [0.88, 1]] },
  };
  for (const [response, { signs, bounds }] of Object.entries(expectations)) {
    const result = simulateScenario({ dose: 3, pulse: 30, tau: 12, response });
    assert.equal(Math.sign(result.summary.peakOes750Deviation), signs[0]);
    assert.equal(Math.sign(result.summary.peakOes811Deviation), signs[1]);
    for (const point of result.samples) {
      assert.ok(point.oes750 >= bounds[0][0] && point.oes750 <= bounds[0][1]);
      assert.ok(point.oes811 >= bounds[1][0] && point.oes811 <= bounds[1][1]);
    }
  }
});

test('restart and repeated scenarios are deterministic and do not mutate defaults', () => {
  const defaultsBefore = { ...DEFAULTS };
  const options = { dose: 1.7, pulse: 18, tau: 4, response: 'mixed' };
  const first = simulateScenario(options);
  simulateScenario({ dose: 0, response: 'increase', probeFraction: 1, wallFraction: 1 });
  const restarted = simulateScenario(options);
  assert.deepEqual(restarted, first);
  assert.deepEqual(DEFAULTS, defaultsBefore);
  const displayed = sampleAt(first, 0);
  displayed.inventory = 1000;
  assert.equal(first.samples[0].inventory, 0);
});

test('invalid controls are bounded or defaulted without NaN or negative loss fractions', () => {
  const inputs = [
    null, false, [], 'not-options',
    { dose: NaN, pulse: Infinity, tau: -1, delay: -10, response: 'unknown', probeLag: -5,
      probeFraction: 2, wallFraction: 2, totalTime: 'bad', injectionStart: Infinity, step: 0 },
    { dose: '2.4', pulse: '7.25', tau: '4', delay: '0', response: '__proto__', probeLag: 1e-300,
      probeFraction: -1, wallFraction: 1, step: '0.2' },
    { dose: 1e300, pulse: -1e300, tau: Infinity, delay: 1e300, totalTime: -2, injectionStart: -3 },
    { dose: null, pulse: '', tau: {}, delay: [], probeFraction: Infinity, wallFraction: NaN },
  ];
  for (const input of inputs) {
    const result = simulateScenario(input);
    assert.ok(result.params.probeFraction + result.params.wallFraction <= 1 + 1e-15);
    assert.ok(result.params.dose >= 0 && result.params.dose <= 3);
    assert.ok(result.params.tau >= 2 && result.params.tau <= 12);
    assert.ok(result.params.pulse >= 3 && result.params.pulse <= 30);
    assert.ok(result.params.delay >= 0 && result.params.delay <= 5);
    for (const point of result.samples) {
      for (const [field, value] of Object.entries(point)) {
        if (field !== 'phase') assert.ok(Number.isFinite(value), `${field} should be finite`);
      }
    }
    for (const value of Object.values(result.summary)) assert.ok(Number.isFinite(value));
  }
});

test('sampleAt clamps, interpolates continuous values, and preserves exact event states', () => {
  const result = simulateScenario();
  assert.deepEqual(sampleAt(result, -10), result.samples[0]);
  assert.deepEqual(sampleAt(result, Infinity), result.samples.at(-1));
  assert.deepEqual(sampleAt(result, NaN), result.samples[0]);
  assert.equal(sampleAt(null, 1), null);
  const a = result.samples.find(point => point.t === 12);
  const b = result.samples.find(point => point.t === 12.1);
  const halfway = sampleAt(result, 12.05);
  close(halfway.inventory, (a.inventory + b.inventory) / 2);
  close(halfway.probeAccum, (a.probeAccum + b.probeAccum) / 2);
  close(halfway.oes750, (a.oes750 + b.oes750) / 2);
  assert.equal(sampleAt(result, 7.999).command, 0);
  assert.equal(sampleAt(result, 8).command, 1);
  assert.equal(sampleAt(result, 8).feed, 0);
  assert.equal(sampleAt(result, 9.499).feed, 0);
  assert.equal(sampleAt(result, 9.5).feed, 1);
  assert.equal(sampleAt(result, 21.5).feed, 0);
});

test('a pulse truncated by the observation window reports only material that has arrived', () => {
  const result = simulateScenario({ injectionStart: 58, delay: 1, pulse: 30, dose: 2 });
  assert.equal(result.samples.at(-1).t, 60);
  close(result.summary.totalInjected, 2);
  assert.equal(result.samples.at(-1).phase, 'injection');
  const notArrived = simulateScenario({ injectionStart: 59, delay: 5 });
  assert.equal(notArrived.summary.totalInjected, 0);
  assert.equal(notArrived.summary.maxInventory, 0);
});

test('CSV repeats uncalibrated concept labels, units and model assumptions on every data row', () => {
  const result = simulateScenario({ response: 'mixed', dose: 1.8, delay: 2.3 });
  const csv = simulationCsv(result);
  assert.ok(csv.startsWith('\uFEFF'));
  const lines = csv.slice(1).trimEnd().split('\r\n');
  assert.equal(lines.length, result.samples.length + 1);
  const headers = lines[0].split(',');
  for (const line of lines.slice(1)) {
    const values = line.split(',');
    assert.equal(values.length, headers.length);
    const row = Object.fromEntries(headers.map((name, i) => [name, values[i]]));
    assert.equal(row.data_kind, 'concept_simulation');
    assert.equal(row.calibration, 'uncalibrated');
    assert.equal(row.amount_unit, 'a.u.');
    assert.equal(row.oes_unit, 'I/I0');
    assert.match(row.assumptions, /no ne\/Te\/size inference/);
    assert.match(row.assumptions, /no oxidation\/re-entrainment/);
    assert.match(row.assumptions, /blank carrier transient omitted/);
    assert.equal(Number(row.dose_relative_rate), 1.8);
    assert.equal(Number(row.delay_s), 2.3);
    assert.equal(row.response, 'mixed');
    assert.equal(Number(row.oes750_coefficient), 0.18);
    assert.equal(Number(row.oes811_coefficient), -0.12);
  }
});

test('Langmuir examples vary independently from OES and share the same timeline and blank', () => {
  const profiles = {density:[-1,0], temperature:[0,-1], combined:[-1,1], unchanged:[0,0]};
  for (const [langmuir, signs] of Object.entries(profiles)) {
    const blank = simulateScenario({langmuir,dose:0});
    assert.ok(blank.samples.every(s => s.neRatio === 1 && s.teRatio === 1));
    const run = simulateScenario({langmuir});
    const alt = simulateScenario({langmuir,response:'increase'});
    const point = sampleAt(run, 17.15);
    const ratios = s => [s.neRatio,s.teRatio];
    assert.deepEqual(ratios(sampleAt(run,9.5)),[1,1]);
    assert.deepEqual(ratios(point).map(x => Math.sign(x-1)),signs);
    assert.deepEqual(ratios(point),ratios(sampleAt(alt,17.15)));
    assert.notEqual(point.oes750, sampleAt(alt,17.15).oes750);
    const rows = simulationCsv(run).trim().split('\r\n');
    const fields = rows[0].split(',');
    const entry = rows[181].split(',');
    assert.equal(entry[fields.indexOf('langmuir_scenario')],langmuir);
    assert.equal(Number(entry[fields.indexOf('assumed_ne_over_ne0')]),run.samples[180].neRatio);
    assert.equal(Number(entry[fields.indexOf('assumed_Te_over_Te0')]),run.samples[180].teRatio);
  }
  assert.equal(simulateScenario({langmuir:'__proto__'}).params.langmuir,DEFAULTS.langmuir);
});
