import { el, won } from "./board-chart.js?v=1";
import { readPrivate, validDate } from "./private-board.js?v=3";
import { readExpenses } from "./my-space-ledger.js?v=4";
import { parseHistory, historicalRows, ledgerRows, rowsForPeriod, readBucketSettings, effectiveBucket, historyName } from "./spending-board.js?v=8";

const omittedFinance = new Set(["이자/대출", "주택청약 납입", "증권/투자"]);
export const outsideBudget = row => row.category === "금융" && omittedFinance.has(row.detail);

export function flexibleCosts(rows, settings, year, month) {
  const selected = rowsForPeriod(rows, year, month);
  const months = new Set(selected.map(row => row.month)).size;
  const items = new Map();
  for (const row of selected) {
    if (effectiveBucket(row, settings) !== "flex") continue;
    const item = items.get(row.id) || {id:row.id, label:row.id.startsWith("m") ? row.category : row.detail,
      category:row.category, amount:0, excluded:outsideBudget(row)};
    item.amount += row.amount;
    items.set(row.id, item);
  }
  return {months, items:[...items.values()].sort((a,b) => b.amount - a.amount || a.label.localeCompare(b.label, "ko")),
    total:[...items.values()].reduce((sum, item) => sum + item.amount, 0)};
}

export async function readSpendingLink(key, view) {
  const combined = view.get("source") !== "ledger";
  const [archive, ledger, prefs] = await Promise.allSettled([
    combined ? readPrivate(key, historyName) : null, readExpenses(key), readBucketSettings(key)
  ]);
  if (prefs.status === "rejected" || archive.status === "rejected") throw Error("spending");
  const history = archive.value ? parseHistory(archive.value) : null;
  if (!history && ledger.status === "rejected") throw Error("ledger");
  const records = ledger.status === "fulfilled" ? ledger.value : [];
  const rows = [...await historicalRows(history), ...ledgerRows(records, history, combined)];
  const year = view.get("year") || rows.reduce((latest, row) => row.month.slice(0,4) > latest ? row.month.slice(0,4) : latest, "");
  const month = view.get("month") || "";
  const description = combined ? "누적 분석 + 이후 가계부" : "일일 가계부만";
  const period = year ? year + "년 " + (month ? Number(month) + "월" : "전체") : "";
  const result = flexibleCosts(rows, prefs.value, year, month);
  const warning = ledger.status === "rejected" ? " 일일 가계부를 읽지 못해 누적 분석 자료만 표시해요." : "";
  const now=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Seoul"}).format(new Date()).slice(0,7);
  const current=rows.filter(r=>r.month===now && !outsideBudget(r));
  return {...result, history, records, period, description, warning, currentMonth:now, currentSpent:current.reduce((n,r)=>n+r.amount,0)};

}

const validAmount = n => Number.isSafeInteger(n) && n >= 0 && n < 1e12;
export function validAssets(a) {
  return a && validDate(a.asOf) && validAmount(a.cash) && validAmount(a.investment?.cost) &&
    validAmount(a.investment.value) && Array.isArray(a.accounts) && a.accounts.length <= 100 &&
    a.accounts.every(row => row && typeof row.name === "string" && row.name.length > 0 && row.name.length <= 100 && validAmount(row.balance)) &&
    Array.isArray(a.deposits) && a.deposits.length <= 120 && a.deposits.every(row => row && /^\d{4}-(0[1-9]|1[0-2])$/.test(row.month) &&
      validAmount(row.installment) && validAmount(row.subscription));
}

function tableRow(label, ...cells) {
  const row = el("tr"), heading = el("th", label);
  heading.scope = "row";
  row.append(heading, ...cells.map(cell => el("td", cell)));
  return row;
}

export function renderFlexible(get, data, cut, error) {
  const rows = data?.items || [];
  get("category-table").hidden = !rows.length;
  get("rate").disabled = !rows.length;
  get("category-rows").replaceChildren();
  get("category-note").textContent = "";
  if (!data) {
    get("category-source").textContent = error ? "소비분석 자료를 열지 못했어요. 소비분석에서 저장 상태를 확인해 주세요." : "소비분석을 불러오는 중…";
    return;
  }
  if (!data.months) {
    get("category-source").textContent = [data.period, data.description, "표시할 지출 기록이 없어요. 소비분석에서 자료와 기간을 확인해 주세요."].filter(Boolean).join(" · ") + data.warning;
    return;
  }
  get("category-source").textContent = data.period + " · " + data.description + " · 줄일 수 있는 비용 합계 " + won(data.total) +
    ". 월평균은 기록이 있는 " + data.months + "개월 기준이며 일부만 기록한 달도 포함해요." + data.warning;
  if (!rows.length) {
    get("category-note").textContent = "이 기간에 ‘줄일 수 있는 비용’으로 분류한 지출이 없어요.";
    return;
  }
  const rate = Number(get("rate").value);
  let totalCut = 0;
  const rendered = rows.map(item => {
    const average = item.amount / data.months;
    const saving = item.excluded ? 0 : Math.round(Math.max(average, 0) * rate / 100);
    totalCut += saving;
    const label = item.label + (item.excluded ? " (목표 계산 제외)" : "");
    const row = tableRow(label, won(item.amount), won(Math.round(average)), won(saving));
    if (item.category !== item.label) row.firstElementChild.append(el("small", item.category));
    return row;
  });
  get("category-rows").replaceChildren(...rendered);
  let note = "이 항목의 지출을 " + rate + "% 줄일 때 월 예상 절감액은 " + won(totalCut) + "이에요.";
  if (cut > 0) note += cut > totalCut ? " 목표 감축액까지 월 " + won(cut - totalCut) + "이 더 필요해요." : " 목표 감축액을 채워요.";
  get("category-note").textContent = note;
}

export function renderAssets(get, assets, finance, capital, financeError) {
  const investment = finance && (!assets || (finance.baseAsOf || finance.asOf) >= (assets.baseAsOf || assets.asOf)) ? finance
    : assets ? {...assets.investment, asOf:assets.asOf} : null;
  const rows = [], dates = [];
  if (investment) {
    const gain = investment.value - investment.cost;
    rows.push(tableRow("주식 매수원금", won(investment.cost)), tableRow("주식 현재 평가액", won(investment.value)),
      tableRow("주식 평가손익", (gain > 0 ? "+" : "") + won(gain)));
    dates.push("투자 " + investment.asOf + " 기준");
  }
  let total;
  if (assets) {
    const savings = assets.accounts.reduce((sum, a) => sum + a.balance, 0);
    for (const account of assets.accounts) rows.push(tableRow(account.name, won(account.balance)));
    rows.push(tableRow("저축 합계", won(savings)), tableRow("입출금·현금", won(assets.cash)));
    dates.push("저축·현금 " + assets.asOf + " 기준");
    total = savings + assets.cash + investment.value;
  }
  get("asset-table").hidden = !rows.length;
  get("asset-rows").replaceChildren(...rows);
  get("asset-source").textContent = [dates.join(" · "), !assets && "‘내 자료 불러오기’에서 자산 내역이 포함된 계획 파일을 연결해 주세요.",
    financeError && "투자 게시판의 저장 자료를 읽지 못했어요."].filter(Boolean).join(" ");
  get("asset-total").textContent = total === undefined ? "" : "주식 평가액 + 저축 + 입출금·현금 = " + won(total) +
    (validAmount(capital) && capital !== total ? ". 계획에 입력한 시작금액은 " + won(capital) + "이에요." : ".");
  const deposits = assets?.deposits || [];
  get("deposits").hidden = !deposits.length;
  get("deposit-rows").replaceChildren(...deposits.map(row => tableRow(row.month, won(row.installment), won(row.subscription), won(row.installment + row.subscription))));
}
