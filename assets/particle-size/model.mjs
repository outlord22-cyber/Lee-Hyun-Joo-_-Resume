/**
 * Local, retrospective size-grade baseline. One vector per independent run.
 * Group/identity, material and SEM information never enter a distance vector.
 * Holdout accuracy is forced-choice (no rejected runs removed from scores).
 * Vote shares and the guard rails below are uncalibrated, not probabilities.
 */
export const CLASSES = Object.freeze(['S', 'M', 'L']);

const oes = ['delta750', 'delta811', 'slope750', 'area750', 'ratioChange',
  'delay750', 'recovery750', 'peakTime750', 'fluct750', 'delta763', 'delta777', 'delta844', 'delta751'];
const probe = ['probeDelta', 'probeSlope', 'probeDelay', 'probeTail'];
// lag is the difference between OES and probe onset, so only combined may use it.
const joint = ['lag', 'correlation'];
const processKeys = ['mass_mg', 'duration', 'rf_w', 'reflected_w',
  'pressure_mtorr', 'ar_sccm', 'o2_sccm', 'carrier_sccm'];
const channels = [
  {id:'oes', name:'OES 단독', keys:oes, required:oes.slice(0, 2)},
  {id:'probe', name:'프로브 단독', keys:probe, required:probe.slice(0, 1)},
  {id:'combined', name:'OES + 프로브', keys:[...oes, ...probe, ...joint], required:['delta750', 'delta811', 'probeDelta']},
  {id:'process', name:'공급량·공정 로그', keys:processKeys, required:['mass_mg']},
];
const values = () => ({S:0, M:0, L:0});
const nonempty = value => String(value ?? '').trim();
const idOf = row => nonempty(row?.id);
const finite = value => (typeof value === 'number' || (typeof value === 'string' && value.trim() !== ''))
  && Number.isFinite(Number(value));
const missing = (row, config) => config.required.filter(key => !finite(row?.[key]));
const emptyMatrix = () => CLASSES.map(() => [0, 0, 0]);
const validGroup = (row, key) => key === 'date'
  ? /^\d{4}-\d{2}-\d{2}$/.test(nonempty(row.date))
  : ['low', 'medium', 'high'].includes(row.dose_group);

function labeled(rows) {
  const data = (Array.isArray(rows) ? rows : []).filter(row =>
    row?.kind === 'sample' && CLASSES.includes(row.label) && row.dose_group !== 'blank');
  const ids = data.map(idOf);
  if (ids.some(id => !id) || new Set(ids).size !== ids.length) {
    return {data, reason:'학습용 Run ID가 비어 있거나 중복됩니다. 각 실험은 한 행만 사용하세요.'};
  }
  return {data, reason:''};
}

function checkCoverage(rows, groupKey) {
  const counts = values();
  for (const row of rows) counts[row.label]++;
  const few = CLASSES.filter(key => counts[key] < 2);
  if (few.length) return '독립 실험이 각 등급에 2회 이상 필요합니다. 부족한 등급은 ' + few.join(', ') + '입니다.';
  if (!['date', 'dose_group'].includes(groupKey)) return '검증 기준은 실험일 또는 공급량이어야 합니다.';
  const name = groupKey === 'date' ? '실험일' : '공급량 그룹';
  if (rows.some(row => !validGroup(row, groupKey))) return name + ' 정보를 확인하세요.';
  const seen = new Set(rows.map(row => row[groupKey]));
  if (seen.size < 2) return name + '이 서로 다른 조건이 2개 이상 필요합니다.';
  const uncovered = CLASSES.filter(c => new Set(rows.filter(row => row.label === c).map(row => row[groupKey])).size < 2);
  if (uncovered.length) return '그룹 하나를 제외하면 학습할 수 없는 등급이 있습니다. ' +
    uncovered.join(', ') + ' 등급을 서로 다른 ' + name + '에 배치하세요.';
  return '';
}

// Train-only feature scaling and complete-column selection. η² is the share
// of that feature's variance explained by grade, used only for description.
function fit(train, config) {
  const columns = [];
  for (const key of config.keys) {
    if (!train.every(row => finite(row[key]))) continue;
    const mean = train.reduce((sum, row) => sum + Number(row[key]), 0) / train.length;
    const within = values(), count = values();
    let total = 0;
    for (const row of train) {
      const deviation = Number(row[key]) - mean;
      total += deviation ** 2;
      within[row.label] += deviation;
      count[row.label]++;
    }
    const sd = Math.sqrt(total / train.length);
    if (!Number.isFinite(sd) || sd <= 1e-12 * Math.max(1, Math.abs(mean))) continue;
    const between = CLASSES.reduce((sum, c) => sum + within[c] ** 2 / count[c], 0);
    columns.push({key, sd, eta:Math.min(1, between / total)});
  }
  return {train, columns};
}

function vote(model, target) {
  // If a held-out run lacks an optional value, use its observed subspace.
  // Other held-out runs never contribute to scaling or feature selection.
  const columns = model.columns.filter(column => finite(target[column.key]));
  if (!columns.length) return {abstain:true, reason:'비교할 수 있는 특징이 없습니다. 유효한 신호와 실험 간 변동을 확인하세요.'};
  const neighbors = model.train.map(row => {
    let sum = 0;
    for (const {key, sd} of columns) sum += ((Number(row[key]) - Number(target[key])) / sd) ** 2;
    return {id:idOf(row), label:row.label, distance:Math.sqrt(sum / columns.length)};
  }).sort((a, b) => a.distance - b.distance || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  if (!Number.isFinite(neighbors[0].distance)) return {abstain:true, reason:'입력값의 수치 범위를 확인하세요.'};

  // Include all points exactly tied at the third-neighbor boundary. For
  // duplicate feature vectors only zero-distance matches participate.
  const exact = neighbors[0].distance < 1e-10;
  const cutoff = exact ? 1e-10 : neighbors[2].distance + 1e-10;
  const used = neighbors.filter(n => n.distance <= cutoff);
  const scores = values();
  let total = 0;
  for (const n of used) {
    const weight = exact ? 1 : 1 / n.distance;
    scores[n.label] += weight;
    total += weight;
  }
  if (!Number.isFinite(total) || total <= 0) return {abstain:true, reason:'이웃의 거리를 계산할 수 없습니다.'};
  for (const c of CLASSES) scores[c] /= total;
  const [predicted, second] = [...CLASSES].sort((a, b) => scores[b] - scores[a]);
  // Heuristics for an exploratory tool, not validated thresholds.
  const outlier = neighbors[0].distance > 2;
  const ambiguous = scores[predicted] - scores[second] < 0.15;
  const reason = outlier ? '가장 가까운 학습 실험과의 표준화 거리가 2를 초과합니다.'
    : ambiguous ? '상위 두 등급의 투표 점수 차이가 15%p 미만입니다.' : '';
  return {predicted, score:scores[predicted], scores, abstain:!!reason, reason,
    neighbors:used.slice(0, 3), neighborCount:used.length, keys:columns.map(c => c.key)};
}

function metrics(matrix) {
  let total = 0, correct = 0, f1 = 0;
  for (let i = 0; i < CLASSES.length; i++) {
    const actual = matrix[i].reduce((a, b) => a + b, 0);
    const predicted = matrix.reduce((sum, row) => sum + row[i], 0);
    total += actual;
    correct += matrix[i][i];
    if (actual + predicted) f1 += 2 * matrix[i][i] / (actual + predicted);
  }
  return {accuracy:correct / total, macroF1:f1 / CLASSES.length};
}

function validate(config, data, groupKey, inputProblem) {
  const eligible = data.filter(row => missing(row, config).length === 0);
  const groups = [...new Set(eligible.map(row => row[groupKey]))];
  const summary = {id:config.id, name:config.name, n:eligible.length, excluded:data.length - eligible.length,
    folds:0, available:false, accuracy:null, macroF1:null, predictions:[], importance:[], matrix:emptyMatrix()};
  const reason = inputProblem || (data.length && !eligible.length
    ? '필수 입력값을 확인하세요. ' + config.required.join(', ')
    : checkCoverage(eligible, groupKey));
  if (reason) return {...summary, reason};
  const predictions = [], matrix = emptyMatrix(), eta = new Map();
  for (const group of groups) {
    const training = eligible.filter(row => row[groupKey] !== group);
    const heldOut = eligible.filter(row => row[groupKey] === group);
    const fitted = fit(training, config);
    for (const row of heldOut) {
      const result = vote(fitted, row);
      if (!result.predicted) return {...summary, reason:group + ' 제외 시 ' + result.reason};
      const {predicted, score, abstain} = result;
      predictions.push({id:idOf(row), actual:row.label, predicted, score, group, abstain});
      matrix[CLASSES.indexOf(row.label)][CLASSES.indexOf(predicted)]++;
    }
    for (const {key, eta:effect} of fitted.columns) eta.set(key, (eta.get(key) ?? 0) + effect);
  }
  // Equal fold weighting. Missing/constant training columns contribute 0.
  const sum = [...eta.values()].reduce((a,b) => a+b, 0);
  const importance = sum > 1e-12
    ? [...eta].map(([key, amount]) => ({key, value:amount / sum})).sort((a,b) => b.value - a.value)
    : [];
  return {...summary, available:true, reason:'', folds:groups.length, matrix, predictions, importance,
    ...metrics(matrix), abstentionRate:predictions.filter(p => p.abstain).length / predictions.length};
}

export function evaluateModels(rows, groupKey = 'date') {
  const {data, reason} = labeled(rows);
  return {groupKey, n:data.length, models:channels.map(config => validate(config, data, groupKey, reason))};
}

/** Fit again on all eligible labeled runs only after a group split is possible.
 * The held-out target must have no label and a unique ID. Its data are never
 * included in validation or feature scaling. Never display a withheld guess
 * as a classification when abstain=true, even with a large vote share.
 */
export function predictRun(rows, modelId, target) {
  const config = channels.find(c => c.id === modelId);
  const decline = reason => ({abstain:true, reason});
  if (!config) return decline('모델을 선택하세요.');
  if (!idOf(target) || target.kind !== 'unknown' || nonempty(target.label) || target.dose_group === 'blank') {
    return decline('정답이 비어 있는 미지 시료의 독립 Run ID를 선택하세요.');
  }
  const {data, reason} = labeled(rows);
  if (reason) return decline(reason);
  if (data.some(row => idOf(row) === idOf(target))) return decline('학습 데이터와 미지 시료의 Run ID가 같습니다.');
  const absent = missing(target, config);
  if (absent.length) return decline('미지 시료의 필수 입력값을 확인하세요. ' + absent.join(', '));
  const eligible = data.filter(row => !missing(row, config).length);
  const problem = checkCoverage(eligible, 'date');
  if (problem && checkCoverage(eligible, 'dose_group')) return decline(problem);
  const result = vote(fit(eligible, config), target);
  if (result.abstain) return decline(result.reason);
  return result;
}
