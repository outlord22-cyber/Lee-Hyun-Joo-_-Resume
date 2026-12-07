import { el, won } from "./board-chart.js?v=1";
import { readPrivate, savePrivate } from "./private-board.js?v=1";
import { parseHistory } from "./spending-board.js?v=4";

const target = 100_000_000;
const storageName = "lee.resume.savings-goal.v1";
const historyName = "lee.resume.spending.v1/history";
const format = "personal-savings-goal-v1";
const moneyKeys = ["capital", "income", "spending", "budget"];
const excluded = new Set(["이자/대출", "주택청약 납입", "증권/투자"]);
const integer = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max;
const validMoney = n => integer(n, 0, 999_999_999_999);

function numberInput(value) {
  const text = value.trim();
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(text)) return NaN;
  return Number(text.replaceAll(",", ""));
}

export function parsePlan(raw) {
  const p = JSON.parse(raw);
  if (p?.format !== format || !moneyKeys.every(k => validMoney(p[k])) ||
      !integer(p.months, 1, 1200) || typeof p.note !== "string" || p.note.length > 480) {
    throw Error("Invalid savings plan");
  }
  if (p.categories !== undefined && (!Array.isArray(p.categories) || p.categories.length > 3 ||
      !p.categories.every(item => item && typeof item.label === "string" && item.label.length > 0 &&
        item.label.length <= 100 && validMoney(item.average)))) throw Error("Invalid budget categories");
  return p;
}

export function recentSpending(history) {
  const periods = Object.keys(history.months).sort().filter(period => {
    const [year, month] = period.split("-").map(Number);
    const lastDay = new Date(Date.UTC(year, month, 0)).toISOString().slice(0,10);
    return period + "-01" >= history.start && lastDay <= history.end;
  }).slice(-3);
  if (!periods.length) return null;
  let sum = 0;
  const flexible = new Map();
  for (const period of periods) {
    for (const [id, amount] of history.months[period]) {
      const [category, detail, kind] = history.groups[id];
      if (category === "금융" && excluded.has(detail)) continue;
      sum += amount;
      if (kind === "flex") flexible.set(detail, (flexible.get(detail) || 0) + amount);
    }
  }
  const average = Math.round(sum / periods.length);
  const categories = [...flexible].sort((a,b) => b[1] - a[1])
    .map(([label,total]) => ({label, average:Math.round(total / periods.length)}))
    .filter(item => item.average > 0 && validMoney(item.average)).slice(0,3);
  return validMoney(average) ? {average, periods, categories} : null;
}

export function goalBudget(capital, income, spending, months) {
  const remaining = Math.max(0, target - capital);
  const required = Math.ceil(remaining / months);
  const limit = Math.max(0, income - required);
  const cut = remaining ? Math.max(0, spending - limit) : 0;
  return {remaining, required, limit, cut, shortfall: Math.max(0, required - income)};
}

export function monthsToGoal(remaining, monthlySaving) {
  if (!remaining) return 0;
  return monthlySaving > 0 ? Math.ceil(remaining / monthlySaving) : null;
}

function duration(months) {
  if (!months) return "목표 달성";
  const years = Math.floor(months / 12), extra = months % 12;
  return [years && years.toLocaleString("ko-KR") + "년", extra && extra + "개월"].filter(Boolean).join(" ");
}

export async function mountSavings(panel, key, signal) {
  const get = name => panel.querySelector("#savings-" + name);
  const form = get("form"), fields = form.elements, budget = get("budget");
  const notice = text => { if (!signal.aborted) get("status").textContent = text; };
  let note = "", categories = [], stored = null;
  function busy(on) {
    get("fields").disabled = on;
    budget.disabled = on;
  }
  function values() {
    return {
      format, capital: numberInput(fields.capital.value), income: numberInput(fields.income.value),
      spending: numberInput(fields.spending.value), months: numberInput(fields.months.value),
      budget: numberInput(budget.value), note, categories
    };
  }
  function fill(plan) {
    for (const name of moneyKeys) fields[name].value = plan[name].toLocaleString("ko-KR");
    fields.months.value = String(plan.months);
    note = plan.note;
    categories = plan.categories || [];
  }
  function drawCategories(cut) {
    const section = get("categories");
    section.hidden = !categories.length || !cut;
    if (section.hidden) return;
    const rate = Number(get("rate").value);
    let totalCut = 0;
    const rows = categories.map(item => {
      const saving = Math.round(item.average * rate / 100);
      totalCut += saving;
      const row = el("tr"), heading = el("th", item.label);
      heading.scope = "row";
      row.append(heading, el("td", won(item.average)), el("td", won(saving)));
      return row;
    });
    get("category-rows").replaceChildren(...rows);
    const difference = cut - totalCut;
    get("category-note").textContent = "이 항목들을 " + rate + "%씩 줄이면 월 " + won(totalCut) +
      "을 아껴요. " + (difference > 0 ? "목표 감축액까지 추가로 " + won(difference) + "이 필요해요." : "목표 감축액을 채워요.");
  }
  function draw() {
    const p = values();
    const complete = [p.capital, p.income, p.spending].every(validMoney) && integer(p.months, 1, 1200);
    get("reference").textContent = note;
    get("results").hidden = !complete;
    get("prompt").hidden = complete;
    if (!complete) return;
    const {remaining, required, limit, cut, shortfall} = goalBudget(p.capital, p.income, p.spending, p.months);
    get("remaining").textContent = won(remaining);
    get("progress").value = Math.min(target, p.capital);
    get("heading").textContent = duration(p.months) + " 목표 예산";
    get("required").textContent = won(required);
    get("limit").textContent = remaining ? won(limit) : "목표 달성";
    get("cut").textContent = won(cut);
    let verdict;
    if (!remaining) verdict = "현재 모은 금액으로 이미 1억 원 목표를 달성했어요.";
    else if (shortfall) verdict = "지출을 0원까지 줄여도 월 " + won(shortfall) + "의 추가 소득이 필요해요. 목표 기간을 늘려 비교해 보세요.";
    else if (cut) verdict = "현재 월평균 " + won(p.spending) + "에서 " + won(cut) + "을 줄이면 목표 기간에 도달해요.";
    else verdict = "현재 지출을 유지해도 목표 기간 안에 모을 수 있어요.";
    get("verdict").textContent = verdict;
    drawCategories(cut);

    const scenarios = new Map();
    function scenario(amount, label) {
      if (validMoney(amount)) scenarios.set(amount, [...(scenarios.get(amount) || []), label]);
    }
    scenario(p.spending, "현재 지출");
    scenario(p.budget, "직접 입력");
    for (const amount of [1_500_000, 1_800_000, 2_000_000]) {
      if (!scenarios.has(amount)) scenario(amount, "");
    }
    const body = get("scenarios");
    body.replaceChildren();
    for (const [expense, labels] of [...scenarios].sort((a,b) => a[0] - b[0])) {
      const net = p.income - expense;
      const months = monthsToGoal(remaining, net);
      const row = el("tr"), heading = el("th", won(expense));
      heading.scope = "row";
      if (labels[0]) heading.append(el("small", labels.join(" · ")));
      if (labels.includes("직접 입력")) row.className = "goal-custom";
      const savings = net < 0 ? won(-net) + " 적자" : won(net);
      row.append(heading, el("td", savings), el("td", months === null ? "도달 불가" : duration(months)));
      body.append(row);
    }
  }
  function validateMoney(input) {
    const value = numberInput(input.value);
    input.setCustomValidity(input.value && !validMoney(value) ? "0 이상의 금액을 원 단위 숫자로 입력해 주세요." : "");
  }
  form.reset();
  get("rate").value = "25";
  for (const name of moneyKeys) fields[name].setCustomValidity("");
  busy(true);
  get("results").hidden = true;
  get("prompt").hidden = true;
  get("reference").textContent = "";
  notice("계획을 불러오는 중…");
  let loadNotice = "";
  try {
    stored = await readPrivate(key, storageName);
    if (signal.aborted) return;
    if (stored) fill(parsePlan(stored));
    else {
      const raw = await readPrivate(key, historyName);
      if (signal.aborted) return;
      const recent = raw && recentSpending(parseHistory(raw));
      if (recent) {
        categories = recent.categories;
        fields.spending.value = recent.average.toLocaleString("ko-KR");
        note = "소비분석의 " + recent.periods.join(", ") + " 월평균을 지출에 입력했어요. 금융 항목 중 이자·대출, 청약 납입, 증권·투자를 제외했어요.";
      }
    }
  } catch { loadNotice = "저장된 자료를 읽지 못했어요. 금액을 직접 입력하거나 개인 계획을 불러와 주세요."; }
  if (signal.aborted) return;
  busy(false);
  draw();
  notice(loadNotice);

  function onInput(event) {
    if (moneyKeys.includes(event.target.name)) validateMoney(event.target);
    draw();
    notice("수정한 값을 다음 방문에도 보려면 계획 저장을 눌러 주세요.");
  }
  form.addEventListener("input", event => { if (event.target !== fields.file) onInput(event); }, {signal});
  budget.addEventListener("input", onInput, {signal});
  get("rate").addEventListener("change", draw, {signal});
  for (const name of moneyKeys) {
    const input = fields[name];
    input.addEventListener("blur", () => {
      const amount = numberInput(input.value);
      if (validMoney(amount)) input.value = amount.toLocaleString("ko-KR");
    }, {signal});
  }
  async function persist(plan) {
    const raw = JSON.stringify(plan);
    const write = async () => {
      if (signal.aborted) return;
      if (await readPrivate(key, storageName) !== stored) throw Error("conflict");
      await savePrivate(key, storageName, raw, signal);
      stored = raw;
    };
    if (navigator.locks) await navigator.locks.request(storageName, write);
    else await write();
  }
  function saveError(error) {
    return error.message === "conflict"
      ? "다른 창에서 계획을 변경했어요. 최신 계획을 확인하려면 게시판을 다시 열어 주세요."
      : "계산은 가능하지만 이 브라우저에 저장하지 못했어요.";
  }
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const plan = values();
    if (!form.reportValidity()) return;
    busy(true);
    try {
      await persist(plan);
      notice("계획을 이 브라우저에 암호화해 저장했어요.");
    } catch (error) { notice(saveError(error)); }
    finally { if (!signal.aborted) busy(false); }
  }, {signal});
  fields.file.addEventListener("change", async event => {
    const file = event.target.files[0];
    if (!file) return;
    busy(true);
    try {
      if (file.size > 8192) throw Error("size");
      const plan = parsePlan(await file.text());
      if (signal.aborted) return;
      fill(plan);
      for (const name of moneyKeys) validateMoney(fields[name]);
      draw();
      try {
        await persist(plan);
        notice("개인 계획을 불러와 이 브라우저에 저장했어요.");
      } catch (error) { notice(saveError(error)); }
    } catch { notice("1억 모으기용 개인 계획 JSON 파일을 선택해 주세요."); }
    finally {
      if (!signal.aborted) {
        fields.file.value = "";
        busy(false);
      }
    }
  }, {signal});
}
