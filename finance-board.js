import { kinds, projectPositions } from "./ledger-flows.js?v=1";
import { readExpenses } from "./my-space-ledger.js?v=4";
import { el, legendRow, palette, pct, ring, won } from "./board-chart.js?v=1";
import { readPrivate, savePrivate, validDate } from "./private-board.js?v=3";

const storageName = "lee.resume.finance.v1/positions";
const amount = n => Number.isSafeInteger(n) && n >= 0;
const label = s => typeof s === "string" && s.trim().length > 0 && s.length <= 180;
const rateText = n => n.toFixed(2) + "%";
const sum = (rows, field) => rows.reduce((n, row) => n + row[field], 0);
const pnl = row => row.value - row.cost;
const signedWon = n => (n > 0 ? "+" : "") + won(n);
const performance = (gain, cost) => cost ? (gain > 0 ? "+" : "") + rateText(100 * gain / cost) : "—";

function parsePositions(raw) {
  const data = JSON.parse(raw);
  if (data?.format !== "personal-finance-positions-v1" || !validDate(data.asOf) ||
      !Array.isArray(data.investments) || !Array.isArray(data.loans) ||
      data.investments.length > 5000 || data.loans.length > 5000) throw Error("format");
  for (const row of data.investments) {
    if (!row || !label(row.name) || !amount(row.cost) || !amount(row.value)) throw Error("holding");
  }
  for (const row of data.loans) {
    if (!row || !label(row.name) || !label(row.group) || !amount(row.balance) ||
        !Number.isFinite(row.rate) || row.rate < 0 || row.rate > 100 ||
        !(row.maturity === null || validDate(row.maturity))) throw Error("loan");
  }
  if (![sum(data.investments,"cost"),sum(data.investments,"value"),sum(data.loans,"balance")].every(amount)) throw Error("total");
  return data;
}

export const positionsName = storageName;
export async function readInvestmentSnapshot(key) {
  const raw = await readPrivate(key, storageName);
  const positions=projectPositions(raw?parsePositions(raw):null,await readExpenses(key));
  if(!positions)return null;
  const {asOf, investments,baseAsOf} = positions;
  return {asOf,baseAsOf, cost:sum(investments, "cost"), value:sum(investments, "value")};
}

function allocation(rows, field, total, get, section, caption) {
  const groups = new Map();
  for (const row of rows) groups.set(row.label, (groups.get(row.label) || 0) + row[field]);
  const ranked = [...groups].filter(([,value]) => value > 0).sort((a,b) => b[1]-a[1]);
  const parts = ranked.slice(0, 4).map(([name,amount],i) => ({name,amount,color:palette[i]}));
  if (ranked.length > 4) {
    const other = ranked.slice(4);
    parts.push({name:"나머지 " + other.length + "개",amount:other.reduce((n,entry) => n+entry[1],0),color:"#89958f"});
  }
  ring(get(section+"-ring"), parts, caption, parts.length ? pct(parts[0].amount,total) : "");
  get(section+"-legend").replaceChildren(...parts.map(p => legendRow(p.name,p.amount,p.color,total)));
  return ranked;
}

function tableRow(name, values) {
  const row = el("tr");
  const heading = el("th",name);
  heading.scope = "row";
  row.append(heading, ...values.map(value => el("td",value)));
  return row;
}

const dayMs = 86_400_000;
const koreaDate = new Intl.DateTimeFormat("sv-SE", {timeZone:"Asia/Seoul",year:"numeric",month:"2-digit",day:"2-digit"});

function breakEven(cost, value, annualRate, asOf, today) {
  if (!cost && !value) return {rise:"—", status:"보유액 없음"};
  if (value >= cost) return {rise:"0%", status:value === cost ? "본전 도달" : "이미 수익", detail:"자료 기준일 현재"};
  if (!value) return {rise:"계산 불가", status:"평가액 0원"};
  const gap = (cost-value)/value;
  const rise = gap*100 < 0.01 ? "0.01% 미만" : "+" + rateText(gap*100);
  if (annualRate <= 0) return {rise, status:"도달 불가", detail:"선택한 상승률 기준"};

  // Exponential interpolation of an effective annual rate over 365 calendar days.
  const exactDays = 365 * Math.log1p(gap) / Math.log1p(annualRate/100);
  const days = Math.max(1, Math.ceil(exactDays - 4*Number.EPSILON*exactDays));
  const target = Date.parse(asOf+"T00:00:00Z") + days*dayMs;
  if (target > Date.UTC(9999,11,31)) return {rise, status:"날짜 범위 초과"};
  const remaining = (target-Date.parse(today+"T00:00:00Z"))/dayMs;
  const status = remaining < 0 ? "가정일 경과" : remaining === 0 ? "D-day" : "D-" + remaining.toLocaleString("ko-KR");
  const duration = days < 365 ? days.toLocaleString("ko-KR")+"일" : "약 "+(days/365).toFixed(1)+"년";
  return {rise, status, detail:new Date(target).toISOString().slice(0,10), duration};
}

function drawRecovery(data, get) {
  const annualRate = Number(get("growth").value);
  const today = koreaDate.format(new Date());
  get("recovery-note").textContent = data.asOf + " 평가액에서 출발해 원금에 닿는 날짜를 계산해요. D-day는 오늘(" + today + ", 한국 시간)부터 그 날짜까지 남은 일수예요.";
  const positions = new Map();
  for (const h of data.investments) {
    const position = positions.get(h.name) || {name:h.name,cost:0,value:0};
    position.cost += h.cost;
    position.value += h.value;
    positions.set(h.name,position);
  }
  const ranked = [...positions.values()].sort((a,b) => b.value - a.value);
  const rows = ranked.map(h => {
    const result = breakEven(h.cost,h.value,annualRate,data.asOf,today);
    const row = tableRow(h.name,[result.rise,""]);
    const cell = row.lastElementChild;
    cell.append(el("strong",result.status));
    if (result.detail) cell.append(el("small",result.detail));
    if (result.duration) cell.append(el("small","기준일부터 "+result.duration));
    return row;
  });
  get("recovery-rows").replaceChildren(...rows);
  get("recovery-empty").hidden = rows.length > 0;
}

export function selectFinanceTab(panel, selected) {
  for (const name of ["invest","loans"]) {
    const tab = panel.querySelector("#finance-"+name+"-tab");
    const active = name === selected;
    tab.setAttribute("aria-selected",String(active));
    tab.tabIndex = active ? 0 : -1;
    panel.querySelector("#finance-"+name+"-view").hidden = !active;
  }
}

function drawInvestments(data, get) {
  const holdings = [...data.investments].sort((a,b) => b.value - a.value);
  const cost = sum(holdings,"cost"), value = sum(holdings,"value"), gain = value-cost;
  get("cost").textContent = won(cost);
  get("value").textContent = won(value);
  get("gain").textContent = signedWon(gain);
  get("return").textContent = performance(gain,cost);
  for (const key of ["gain","return"]) get(key).className = gain < 0 ? "loss" : gain > 0 ? "gain" : "";
  get("invest-count").textContent = holdings.length + "개";
  const ranked = allocation(holdings.map(h => ({label:h.name,value:h.value})), "value", value, get, "invest", "1위 비중");
  const top = ranked.slice(0,2);
  get("concentration").textContent = top.length
    ? top.map(([name]) => name).join(" · ") + " 합계가 전체 평가액의 " + pct(top.reduce((n,row) => n+row[1],0),value) + "예요."
    : "비중을 계산할 투자 평가액이 없어요.";
  const netByName = new Map();
  for (const h of holdings) netByName.set(h.name,(netByName.get(h.name) || 0) + pnl(h));
  const losses = [...netByName].filter(([,n]) => n < 0).sort((a,b) => a[1]-b[1]);
  get("loss").textContent = losses.length
    ? "평가손실이 가장 큰 종목은 " + losses[0][0] + "예요. 손실 " + won(-losses[0][1]) +
      "으로, 손실이 난 종목의 손실액 합계 중 " + pct(losses[0][1],losses.reduce((n,item) => n+item[1],0)) + "를 차지해요."
    : holdings.length ? "평가손실이 난 종목은 없어요." : "요약 파일에 보유 종목이 없어요.";
  get("holdings").replaceChildren(...holdings.map(h => tableRow(h.name, [won(h.cost),won(h.value),signedWon(pnl(h)),performance(pnl(h),h.cost)])));
}

function drawDebt(data, get) {
  const loans = [...data.loans].sort((a,b) => b.rate-a.rate || b.balance-a.balance);
  const balance = sum(loans,"balance");
  const annual = loans.reduce((n,l) => n+l.balance*l.rate/100,0);
  get("debt").textContent = won(balance);
  get("rate").textContent = balance ? rateText(100*annual/balance) : "—";
  const incomplete=loans.some(l=>l.balance && l.rateUnknown);
  if(incomplete)get("rate").textContent="금리 미입력";
  get("interest").textContent = incomplete?"금리 미입력":won(Math.round(annual));
  get("monthly").textContent = incomplete?"금리 미입력":won(Math.round(annual/12));
  get("loan-count").textContent = loans.length + "건";
  allocation(loans.map(l => ({label:l.group,balance:l.balance})), "balance", balance, get, "debt", "1위 비중");
  const active = loans.filter(l => l.balance > 0);
  const highest = active.find(l=>!l.rateUnknown);
  get("high-rate").textContent = highest
    ? "잔액이 있는 대출 중 최고 금리는 연 " + rateText(highest.rate) + "예요. 해당 대출은 " +
      active.filter(l => l.rate === highest.rate).map(l => l.name + " (" + won(l.balance) + ")").join(", ") + "예요."
    : active.length?"대출 금리가 입력되지 않았어요.":"현재 잔액이 있는 대출이 없어요.";
  const dated = active.filter(l => l.maturity && l.maturity >= data.asOf).sort((a,b) => a.maturity.localeCompare(b.maturity));
  const nextMonth = dated[0]?.maturity.slice(0,7);
  const next = dated.filter(l => l.maturity.startsWith(nextMonth));
  get("next").textContent = next.length
    ? nextMonth.replace("-","년 ") + "월에 " + next.length + "건의 만기가 모여 있어요. 이 대출들의 기준일 잔액은 " + won(sum(next,"balance")) + "이에요."
    : "기준일 이후 만기일이 확인된 대출이 없어요.";
  get("upcoming").replaceChildren(...next.map(l => el("li",l.maturity + " · " + l.name + " · " + won(l.balance))));
  get("loans").replaceChildren(...loans.map(l => tableRow(l.name, [won(l.balance),l.rateUnknown?"미입력":rateText(l.rate),l.maturity || "만기일 미제공"])));
}

export async function mountFinance(panel, key, signal) {
  const get = suffix => panel.querySelector("#finance-"+suffix);
  const input = get("import"), content = get("content"), status = get("status");
  let positions = null;
  function refreshRecovery() {
    if (positions) drawRecovery(positions,get);
  }
  get("growth").addEventListener("change",refreshRecovery,{signal});
  window.addEventListener("focus",refreshRecovery,{signal});
  for (const name of ["invest","loans"]) {
    get(name+"-tab").addEventListener("keydown",event => {
      const other = name === "invest" ? "loans" : "invest";
      const target = {ArrowLeft:other,ArrowRight:other,Home:"invest",End:"loans"}[event.key];
      if (typeof target !== "string") return;
      event.preventDefault();
      get(target+"-tab").focus();
      get(target+"-tab").click();
    },{signal});
  }
  function show(data,entries=[]) {
    for(const [id,types] of [["invest-activity",["invest"]],["loan-activity",["borrow","repay","interest"]]]){
      const group=get(id),list=group.querySelector("ul");
      const selected=entries.filter(e=>types.includes(e.kind)).sort((a,b)=>b.date.localeCompare(a.date)||b.createdAt-a.createdAt);
      group.hidden=!selected.length;
      list.replaceChildren(...selected.map(e=>el("li",e.date+" · "+e.account+" · "+kinds[e.kind]+" "+won(e.amount))));
    }
    positions = data;
    content.hidden = !data;
    get("date").textContent = data ? (data.baseAsOf ? "자료 기준일 "+data.baseAsOf+" · " : "")+"가계부 반영 기준일 "+data.asOf+" · 신규 매수는 매수가로 평가" : "";
    if (data) {
      drawInvestments(data,get);
      refreshRecovery();
      drawDebt(data,get);
    }
  }
  let revision = 0;
  async function restore() {
    const current = ++revision;
    try {
      const raw = await readPrivate(key,storageName);
      if (signal.aborted || current !== revision) return;
      const entries=await readExpenses(key), projected=projectPositions(raw?parsePositions(raw):null,entries);
      if(signal.aborted || current!==revision)return;
      show(projected,entries);
      status.textContent = projected ? "" : "투자·대출 요약 파일을 한 번 불러오면 두 탭에서 확인할 수 있어요.";
    } catch {
      if (signal.aborted || current !== revision) return;
      show(null);
      status.textContent = "저장된 자료를 열지 못했어요. 요약 파일을 다시 선택해 주세요.";
    }
  }
  input.disabled = true;
  show(null);
  status.textContent = "불러오는 중…";
  await restore();
  if (signal.aborted) return;
  input.disabled = false;
  input.addEventListener("change",async () => {
    const file = input.files[0];
    if (!file) return;
    input.disabled = true;
    ++revision;
    let data;
    try {
      if (file.size > 2_000_000) throw Error("size");
      data = parsePositions(await file.text()); data.loadedAt=Date.now();
      if (signal.aborted) return;
      await savePrivate(key,storageName,JSON.stringify(data),signal);
      if (signal.aborted) return;
      await restore();
      status.textContent = "내 공간에 저장했어요.";
    } catch {
      if (signal.aborted) return;
      if (data) await restore();
      status.textContent = data ? "저장하지 못했어요. 연결을 확인한 뒤 파일을 다시 선택해 주세요." :
        "파일 형식을 확인해 주세요. 투자·대출 요약 JSON 파일을 선택해야 해요.";
    } finally {
      if (!signal.aborted) { input.value = ""; input.disabled = false; }
    }
  },{signal});
  window.addEventListener("private-records",e=>{if(e.detail.some(k=>k.startsWith("expense/")))restore();},{signal});
  window.addEventListener("storage",event => {
    if (event.key === storageName || event.key === null) restore();
  },{signal});
}
