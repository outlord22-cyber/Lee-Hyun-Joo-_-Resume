import { projectAssets } from "./ledger-flows.js?v=1";
import { el, won } from "./board-chart.js?v=1";
import { readPrivate, savePrivate } from "./private-board.js?v=3";
import { parseHistory, historyName, bucketPrefix } from "./spending-board.js?v=8";
import { positionsName, readInvestmentSnapshot } from "./finance-board.js?v=4";
import { outsideBudget, readSpendingLink, renderAssets, renderFlexible, validAssets } from "./savings-links.js?v=4";

const target = 100_000_000;
const storageName = "lee.resume.savings-goal.v1";
const format = "personal-savings-goal-v1";
const moneyKeys = ["capital", "income", "spending", "budget"];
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
  if (p.assetSnapshot !== undefined && !validAssets(p.assetSnapshot)) throw Error("Invalid asset snapshot");
  if (p.spendingHistory !== undefined) parseHistory(JSON.stringify(p.spendingHistory));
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
  for (const period of periods) {
    for (const [id, amount] of history.months[period]) {
      const [category, detail] = history.groups[id];
      if (outsideBudget({category, detail})) continue;
      sum += amount;
    }
  }
  const average = Math.round(sum / periods.length);
  return validMoney(average) ? {average, periods} : null;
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
  let note = "", assets = null, stored = null, savedPlan = null;
  let linked = null, finance = null, spendingError = false, financeError = false, revision = 0;
  const view = new URLSearchParams(location.hash.split("?")[1] || "");
  function busy(on) {
    get("fields").disabled = on;
    budget.disabled = on;
  }
  function values() {
    return {
      format, capital: numberInput(fields.capital.value), income: numberInput(fields.income.value),
      spending: numberInput(fields.spending.value), months: numberInput(fields.months.value),
      budget: numberInput(budget.value), note, ...(assets ? {assetSnapshot:assets} : {})
    };
  }
  function fill(plan) {
    for (const name of moneyKeys) fields[name].value = plan[name].toLocaleString("ko-KR");
    fields.months.value = String(plan.months);
    note = plan.note;
    if (plan.assetSnapshot) assets = plan.assetSnapshot;
  }
  async function refreshLinks() {
    const current = ++revision;
    const [costs, positions] = await Promise.allSettled([readSpendingLink(key, view), readInvestmentSnapshot(key)]);
    if (signal.aborted || current !== revision) return;
    spendingError = costs.status === "rejected";
    financeError = positions.status === "rejected";
    linked = spendingError ? null : costs.value;
    finance = financeError ? null : positions.value;
    draw();
  }
  function draw() {
    const p = values();
    const updatedAssets=projectAssets(assets,linked?.records||[]);
    const amountOf=a=>a.cash+a.accounts.reduce((n,x)=>n+x.balance,0)+a.investment.value;
    let delta=assets?amountOf(updatedAssets)-amountOf(assets)-updatedAssets.loanPrincipal:0;
    if(assets && finance && (finance.baseAsOf||finance.asOf)>=assets.asOf)delta+=finance.value-updatedAssets.investment.value;
    if(validMoney(p.capital))p.capital=Math.max(0,p.capital+delta);
    const complete = [p.capital, p.income, p.spending].every(validMoney) && integer(p.months, 1, 1200);
    get("reference").textContent = [note,delta?"기준 자산 변동 "+(delta>0?"+":"")+won(delta)+"을 반영한 목표 계산 금액은 "+won(p.capital)+"이에요.":""].filter(Boolean).join(" ");
    get("results").hidden = !complete;
    get("prompt").hidden = complete;
    const projection = complete ? goalBudget(p.capital, p.income, p.spending, p.months) : null;
    renderFlexible(get, linked, projection?.cut, spendingError);
    renderAssets(get, updatedAssets, finance, p.capital, financeError);
    if (!complete) return;
    const {remaining, required, limit, cut, shortfall} = projection;
    get("remaining").textContent = won(remaining);
    get("progress").value = Math.min(target, p.capital);
    get("heading").textContent = duration(p.months) + " 목표 예산";
    get("required").textContent = won(required);
    get("limit").textContent = remaining ? won(limit) : "목표 달성";
    get("cut").textContent = won(cut);
    const left=limit-(linked?.currentSpent||0);
    get("actual").textContent = linked ? linked.currentMonth.replace("-","년 ")+"월 실제 생활비 "+won(linked.currentSpent)+
      (remaining ? " · 목표 지출 한도"+(left>=0?"까지 "+won(left)+" 남음":"보다 "+won(-left)+" 초과") : "") : "";
    let verdict;
    if (!remaining) verdict = "현재 모은 금액으로 이미 1억 원 목표를 달성했어요.";
    else if (shortfall) verdict = "지출을 0원까지 줄여도 월 " + won(shortfall) + "의 추가 소득이 필요해요. 목표 기간을 늘려 비교해 보세요.";
    else if (cut) verdict = "현재 월평균 " + won(p.spending) + "에서 " + won(cut) + "을 줄이면 목표 기간에 도달해요.";
    else verdict = "현재 지출을 유지해도 목표 기간 안에 모을 수 있어요.";
    get("verdict").textContent = verdict;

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
  draw();
  notice("계획을 불러오는 중…");
  let loadNotice = "";
  try {
    stored = await readPrivate(key, storageName);
    if (signal.aborted) return;
    if (stored) {
      savedPlan = parsePlan(stored);
      fill(savedPlan);
    }
  } catch { loadNotice = "저장된 계획을 읽지 못했어요. 금액을 직접 입력하거나 개인 계획을 불러와 주세요."; }
  if (signal.aborted) return;
  await refreshLinks();
  if (signal.aborted) return;
  if (!stored && linked?.history) {
    const recent = recentSpending(linked.history);
    if (recent) {
      fields.spending.value = recent.average.toLocaleString("ko-KR");
      note = "소비분석의 " + recent.periods.join(", ") + " 월평균을 지출에 입력했어요. 금융 항목 중 이자·대출, 청약 납입, 증권·투자를 제외했어요.";
    }
  }
  window.addEventListener("storage", event => {
    if (event.key === null || event.key === historyName || event.key === positionsName || event.key?.startsWith(bucketPrefix)) refreshLinks();
  }, {signal});
  window.addEventListener("focus", refreshLinks, {signal});
  window.addEventListener("private-records",async e=>{
    if(e.detail.some(k=>k.startsWith("expense/")))refreshLinks();
    if(e.detail.includes(storageName) && document.activeElement?.form!==form){
      const next=await readPrivate(key,storageName);
      if(!signal.aborted && next && next!==stored){stored=next;savedPlan=parsePlan(next);fill(savedPlan);draw();}
    }
  },{signal});
  const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("lee.resume.expenses.changed") : null;
  if (channel) {
    channel.onmessage = refreshLinks;
    signal.addEventListener("abort", () => channel.close(), {once:true});
  }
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
      savedPlan = plan;
    };
    if (navigator.locks) await navigator.locks.request(storageName, write);
    else await write();
  }
  function saveError(error) {
    return error.message === "conflict"
      ? "다른 창에서 계획을 변경했어요. 최신 계획을 확인하려면 게시판을 다시 열어 주세요."
      : "계산은 가능하지만 내 공간에 저장하지 못했어요.";
  }
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const plan = values();
    if (!form.reportValidity()) return;
    busy(true);
    try {
      await persist(plan);
      notice("계획을 내 공간에 암호화해 저장했어요.");
    } catch (error) { notice(saveError(error)); }
    finally { if (!signal.aborted) busy(false); }
  }, {signal});
  fields.file.addEventListener("change", async event => {
    const file = event.target.files[0];
    if (!file) return;
    busy(true);
    try {
      if (file.size > 2_000_000) throw Error("size");
      const plan = parsePlan(await file.text());
      if (signal.aborted) return;
      const keepPlan = Boolean(savedPlan && plan.assetSnapshot);
      if (plan.assetSnapshot) {plan.assetSnapshot.loadedAt=Date.now(); assets = plan.assetSnapshot;}
      if (!keepPlan) fill(plan);
      for (const name of moneyKeys) validateMoney(fields[name]);
      draw();
      try {
        if (plan.spendingHistory) {
          await savePrivate(key, historyName, JSON.stringify(plan.spendingHistory), signal, {onlyIfMissing:true});
        }
        if (signal.aborted) return;
        // A data refresh keeps previously saved inputs, including when an edit is in progress.
        const next = keepPlan ? {...savedPlan, assetSnapshot:assets} : values();
        await persist(next);
        if (signal.aborted) return;
        await refreshLinks();
        notice(keepPlan ? "소비·자산 내역을 연결했어요. 기존 저축 계획의 입력값을 유지했어요." : "개인 계획을 불러와 내 공간에 저장했어요.");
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
