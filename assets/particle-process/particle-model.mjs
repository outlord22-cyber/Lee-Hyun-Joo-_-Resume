/**
 * Educational, uncalibrated particle-process model.
 *
 * Every amount is an arbitrary relative amount (a.u.); this is not a particle
 * counter, film-thickness measurement, or prediction of electron parameters.
 * A prescribed delay represents transport from a side injection port. The
 * chamber itself is a well-mixed 0D inventory, not a spatial/force simulation.
 * Oxidation, surface removal/re-entrainment and carrier-only transients are
 * omitted. The OES coefficients below are illustrative, not literature values.
 */
export const DEFAULTS = Object.freeze({
  dose: 1,
  pulse: 12,
  tau: 6,
  delay: 1.5,
  response: 'decrease',
  langmuir: 'density',
  probeLag: 2,
  probeFraction: 0.12,
  wallFraction: 0.28,
  totalTime: 60,
  injectionStart: 8,
  step: 0.1,
});

const RESPONSE_COEFFICIENTS = Object.freeze({
  decrease: Object.freeze([-0.25, -0.16]),
  increase: Object.freeze([0.22, 0.13]),
  mixed: Object.freeze([0.18, -0.12]),
});
// Independently chosen hypotheses for fractional changes from the pre-feed
// baseline. No I-V inversion and no mapping from emission to plasma quantities.
const LANGMUIR_CASES = Object.freeze({
  density: Object.freeze([-0.20, 0]),
  temperature: Object.freeze([0, -0.10]),
  combined: Object.freeze([-0.20, 0.10]),
  unchanged: Object.freeze([0, 0]),
});
const HALF_RESPONSE_INVENTORY = 4;
const CONTINUOUS_FIELDS = [
  'inventory', 'probeRate', 'probeActual', 'probeAccum', 'oes750', 'oes811',
  'injected', 'exhausted', 'wall', 'neRatio', 'teRatio',
];

function numeric(value, fallback) {
  if (typeof value !== 'number' && typeof value !== 'string') return fallback;
  if (typeof value === 'string' && !value.trim()) return fallback;
  const result = Number(value);
  return Number.isFinite(result) ? result : fallback;
}

function bounded(value, fallback, minimum, maximum) {
  return Math.max(minimum, Math.min(maximum, numeric(value, fallback)));
}

function normalize(input) {
  const value = input && typeof input === 'object' && !Array.isArray(input)
    ? input : {};
  const totalTime = bounded(value.totalTime, DEFAULTS.totalTime, 1, 60);
  let probeFraction = bounded(value.probeFraction, DEFAULTS.probeFraction, 0, 1);
  let wallFraction = bounded(value.wallFraction, DEFAULTS.wallFraction, 0, 1);
  const fractionSum = probeFraction + wallFraction;
  // Invalid fractions cannot create mass. Preserve their ratio when normalizing.
  if (fractionSum > 1) {
    probeFraction /= fractionSum;
    wallFraction /= fractionSum;
  }
  return Object.freeze({
    dose: bounded(value.dose, DEFAULTS.dose, 0, 3),
    pulse: bounded(value.pulse, DEFAULTS.pulse, 3, 30),
    tau: bounded(value.tau, DEFAULTS.tau, 2, 12),
    delay: bounded(value.delay, DEFAULTS.delay, 0, 5),
    response: Object.hasOwn(RESPONSE_COEFFICIENTS, value.response)
      ? value.response : DEFAULTS.response,
    langmuir: Object.hasOwn(LANGMUIR_CASES, value.langmuir)
      ? value.langmuir : DEFAULTS.langmuir,
    probeLag: bounded(value.probeLag, DEFAULTS.probeLag, 0, 60),
    probeFraction,
    wallFraction,
    totalTime,
    injectionStart: bounded(value.injectionStart, DEFAULTS.injectionStart, 0, totalTime),
    step: bounded(value.step, DEFAULTS.step, 0.01, 1),
  });
}

function arrivalStart(params) {
  return params.injectionStart + params.delay;
}

function rateAt(t, start, params) {
  return t >= start && t < start + params.pulse ? params.dose : 0;
}

function phaseAt(t, params) {
  const start = arrivalStart(params);
  // Phase follows the scheduled ARRIVAL window, including in a dose=0 blank.
  if (t < start) return 'baseline';
  if (t < start + params.pulse) return 'injection';
  return 'recovery';
}

function injectedAt(t, params) {
  return params.dose * Math.min(params.pulse, Math.max(0, t - arrivalStart(params)));
}

function grid(params) {
  const times = [0, params.totalTime];
  const count = Math.floor(params.totalTime / params.step);
  for (let i = 1; i <= count; i += 1) {
    const t = Number((i * params.step).toFixed(12));
    if (t > 0 && t < params.totalTime) times.push(t);
  }
  // Include every event so no time interval straddles a change in feed rate.
  // Event times need not be integer multiples of the display time step.
  for (const t of [
    params.injectionStart,
    params.injectionStart + params.pulse,
    arrivalStart(params),
    arrivalStart(params) + params.pulse,
  ]) {
    if (t > 0 && t < params.totalTime) times.push(t);
  }
  return [...new Set(times)].sort((a, b) => a - b);
}

function rampLoss(dt, tau) {
  const x = dt / tau;
  // tau * (x - (1 - exp(-x))), without cancellation for tiny event intervals.
  if (x < 1e-4) {
    return tau * x * x * (0.5 - x / 6 + x * x / 24 - x * x * x / 120);
  }
  return tau * (x + Math.expm1(-x));
}

function exponentialConvolution(dt, tau, lag) {
  // Integral exp(-(dt-s)/lag) * exp(-s/tau) ds over s=0..dt.
  // This stable form also covers nearly equal time constants and tiny lag.
  const difference = Math.abs(1 / lag - 1 / tau);
  if (difference === 0) return dt * Math.exp(-dt / tau);
  return Math.exp(-dt / Math.max(tau, lag))
    * (-Math.expm1(-dt * difference)) / difference;
}

function advance(state, dt, feed, params) {
  const decay = Math.exp(-dt / params.tau);
  const removedFraction = -Math.expm1(-dt / params.tau);
  const inventory = state.inventory * decay + feed * params.tau * removedFraction;
  const lostInStep = state.inventory * removedFraction + feed * rampLoss(dt, params.tau);
  const lost = state.lost + lostInStep;
  const before = state.lost * params.probeFraction;
  const probeActual = lost * params.probeFraction;
  let probeAccum = probeActual;
  if (params.probeLag > 0) {
    const lagDecay = Math.exp(-dt / params.probeLag);
    const lagRemoved = -Math.expm1(-dt / params.probeLag);
    const convolution = exponentialConvolution(dt, params.tau, params.probeLag);
    // Exact solution of y'=(P-y)/lag, where P is physical cumulative deposition.
    // Evolve the nonnegative lag gap P-y, then recover the sensor output y.
    const gap = (before - state.probeAccum) * lagDecay
      + params.probeFraction * (
        feed * params.probeLag * lagRemoved
        + (state.inventory / params.tau - feed) * convolution
      );
    const candidate = probeActual - gap;
    // Guard only floating-point cancellation: an increasing deposit cannot
    // yield a falling cumulative sensor reading or exceed its physical target.
    probeAccum = Math.min(probeActual, Math.max(state.probeAccum, candidate));
  }
  return { inventory, lost, probeAccum };
}

function sample(t, state, params) {
  const saturation = state.inventory / (state.inventory + HALF_RESPONSE_INVENTORY);
  const [coefficient750, coefficient811] = RESPONSE_COEFFICIENTS[params.response];
  const [neChange, teChange] = LANGMUIR_CASES[params.langmuir];
  const exhaustFraction = Math.max(0, 1 - params.probeFraction - params.wallFraction);
  return {
    t,
    command: rateAt(t, params.injectionStart, params),
    feed: rateAt(t, arrivalStart(params), params),
    inventory: state.inventory,
    probeRate: params.probeFraction * state.inventory / params.tau,
    probeActual: state.lost * params.probeFraction,
    probeAccum: state.probeAccum,
    oes750: 1 + coefficient750 * saturation,
    oes811: 1 + coefficient811 * saturation,
    neRatio: 1 + neChange * saturation,
    teRatio: 1 + teChange * saturation,
    injected: injectedAt(t, params),
    exhausted: state.lost * exhaustFraction,
    wall: state.lost * params.wallFraction,
    phase: phaseAt(t, params),
  };
}

/**
 * Simulate C'=feed-C/tau with exact constant-feed steps and event boundaries.
 * Amounts are arbitrary units, rates are relative amount/s, times are seconds.
 * `injected` counts material that has arrived, not material still in transport.
 * `probeActual` is physical accumulated deposition; `probeAccum` is its lagged
 * sensor indication. Residual chamber inventory keeps depositing after feed OFF.
 * Peak OES deviations are SIGNED changes in I/I0, not percentages or densities.
 */
export function simulateScenario(input = {}) {
  const params = normalize(input);
  const times = grid(params);
  let state = { inventory: 0, lost: 0, probeAccum: 0 };
  const samples = [sample(0, state, params)];
  for (let i = 1; i < times.length; i += 1) {
    const left = times[i - 1];
    state = advance(state, times[i] - left, rateAt(left, arrivalStart(params), params), params);
    samples.push(sample(times[i], state, params));
  }
  let maxInventory = 0;
  let peakOes750Deviation = 0;
  let peakOes811Deviation = 0;
  let maxBudgetError = 0;
  for (const point of samples) {
    maxInventory = Math.max(maxInventory, point.inventory);
    const deviation750 = point.oes750 - 1;
    const deviation811 = point.oes811 - 1;
    if (Math.abs(deviation750) > Math.abs(peakOes750Deviation)) peakOes750Deviation = deviation750;
    if (Math.abs(deviation811) > Math.abs(peakOes811Deviation)) peakOes811Deviation = deviation811;
    const error = Math.abs(point.injected - point.inventory - point.probeActual - point.wall - point.exhausted);
    maxBudgetError = Math.max(maxBudgetError, error);
  }
  const final = samples.at(-1);
  return {
    params,
    samples,
    summary: {
      totalInjected: final.injected,
      maxInventory,
      peakOes750Deviation,
      peakOes811Deviation,
      finalProbeAccum: final.probeAccum,
      maxBudgetError,
    },
  };
}

/**
 * Clamp time to the sampled interval and linearly interpolate continuous data.
 * Command/feed and phase remain exact right-continuous event signals, not ramps.
 * Returns a fresh object; invalid/empty results return null. Invalid time -> start.
 */
export function sampleAt(result, t) {
  if (!result || !Array.isArray(result.samples) || !result.samples.length) return null;
  const { samples, params } = result;
  const first = samples[0];
  const last = samples.at(-1);
  let requested = typeof t === 'number' || (typeof t === 'string' && t.trim())
    ? Number(t) : first.t;
  if (Number.isNaN(requested)) requested = first.t;
  const target = Math.max(first.t, Math.min(last.t, requested));
  if (target <= first.t) return { ...first };
  if (target >= last.t) return { ...last };
  let left = 0;
  let right = samples.length - 1;
  while (right - left > 1) {
    const middle = Math.floor((left + right) / 2);
    if (samples[middle].t <= target) left = middle;
    else right = middle;
  }
  const a = samples[left];
  const b = samples[right];
  const fraction = (target - a.t) / (b.t - a.t);
  const point = { ...a, t: target };
  for (const field of CONTINUOUS_FIELDS) point[field] = a[field] + fraction * (b[field] - a[field]);
  point.command = rateAt(target, params.injectionStart, params);
  point.feed = rateAt(target, arrivalStart(params), params);
  point.phase = phaseAt(target, params);
  return point;
}

function csvCell(value) {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** CSV always carries the concept/uncalibrated labels, units and assumptions. */
export function simulationCsv(result) {
  if (!result?.params || !Array.isArray(result.samples)) {
    throw new TypeError('simulationCsv expects a simulateScenario result');
  }
  const params = result.params;
  const coefficients = RESPONSE_COEFFICIENTS[params.response];
  const headers = [
    'data_kind', 'calibration', 'model', 'amount_unit', 'time_unit', 'oes_unit',
    'assumptions', 'dose_relative_rate', 'pulse_s', 'tau_s', 'delay_s', 'response',
    'probe_lag_s', 'probe_fraction', 'wall_fraction', 'exhaust_fraction',
    'total_time_s', 'injection_start_s', 'step_s',
    'oes750_coefficient', 'oes811_coefficient', 'oes_half_response_inventory_au',
    't_s', 'command_relative_rate', 'feed_relative_rate', 'inventory_au',
    'probe_rate_au_per_s', 'probe_actual_au', 'probe_accum_au',
    'oes750_I_over_I0', 'oes811_I_over_I0', 'injected_au', 'exhausted_au', 'wall_au', 'phase',
    'langmuir_scenario', 'assumed_ne_coefficient', 'assumed_Te_coefficient',
    'assumed_ne_over_ne0', 'assumed_Te_over_Te0',
  ];
  const metadata = [
    'concept_simulation', 'uncalibrated', 'well_mixed_0D_v2', 'a.u.', 's', 'I/I0',
    'prescribed transport delay; residence loss split into probe/wall/exhaust; arbitrary OES coefficients; lagged cumulative deposition; no oxidation/re-entrainment; blank carrier transient omitted; no ne/Te/size inference; assumed Langmuir ratios use C/(C+4) independently of OES; no measured I-V',
    params.dose, params.pulse, params.tau, params.delay, params.response,
    params.probeLag, params.probeFraction, params.wallFraction,
    Math.max(0, 1 - params.probeFraction - params.wallFraction),
    params.totalTime, params.injectionStart, params.step,
    coefficients[0], coefficients[1], HALF_RESPONSE_INVENTORY,
  ];
  const lines = [headers.map(csvCell).join(',')];
  for (const point of result.samples) {
    lines.push([...metadata,
      point.t, point.command, point.feed, point.inventory, point.probeRate,
      point.probeActual, point.probeAccum, point.oes750, point.oes811,
      point.injected, point.exhausted, point.wall, point.phase,
      params.langmuir, ...LANGMUIR_CASES[params.langmuir], point.neRatio, point.teRatio,
    ].map(csvCell).join(','));
  }
  // UTF-8 BOM helps spreadsheet applications preserve labels; CRLF is CSV-safe.
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
