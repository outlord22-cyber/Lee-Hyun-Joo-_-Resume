import { beyond } from "./ledger-flows.js?v=1";
import { el, won } from "./board-chart.js?v=1";
import { ownExpense } from "./my-space-ledger.js?v=4";

export function validateRecurring(items, periods) {
  if (items === undefined) return;
  const names = new Set();
  if (!Array.isArray(items) || items.length > 500) throw Error("Invalid recurring expenses");
  for (const item of items) {
    if (!item || !["bill", "review"].includes(item.kind) ||
        ![item.name, item.detail].every(s => typeof s === "string" && s.trim() && s.length <= 160) ||
        names.has(item.name) || !item.months || typeof item.months !== "object" || Array.isArray(item.months)) {
      throw Error("Invalid recurring item");
    }
    names.add(item.name);
    const values = Object.entries(item.months);
    if (!values.length || !values.every(([m, n]) => Object.hasOwn(periods, m) && Number.isSafeInteger(n) && Math.abs(n) <= 999999999999)) {
      throw Error("Invalid recurring amounts");
    }
  }
}

function monthShift(month, shift) {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + shift, 1)).toISOString().slice(0, 7);
}

function observedPattern(amounts, month) {
  const recent = [-2, -1, 0].map(n => amounts[monthShift(month, n)]);
  if (recent.every(n => n !== undefined)) {
    return recent.every(n => n === recent[0]) ? "최근 3개월 동일" : "최근 3개월 변동";
  }
  return "";
}

function manualCandidates(entries, month, history) {
  const months = [-2, -1, 0].map(n => monthShift(month, n));
  const grouped = new Map();
  for (const e of entries) {
    const m = e.date.slice(0, 7), name = (e.memo || "").trim().replace(/\s+/g, " ");
    if (!name || !months.includes(m) || (history && e.date >= history.start && !beyond(e.date,history.end,e,history.loadedAt))) continue;
    const key = JSON.stringify([e.category, name]);
    if (!grouped.has(key)) grouped.set(key, {name, category:e.category, byMonth:new Map()});
    const {byMonth} = grouped.get(key);
    byMonth.set(m, [...(byMonth.get(m) || []), e]);
  }
  const candidates = [];
  for (const {name, category, byMonth} of grouped.values()) {
    if (!months.every(m => byMonth.get(m)?.length === 1)) continue;
    const records = months.map(m => byMonth.get(m)[0]);
    const days = records.map(e => Number(e.date.slice(8)));
    if (Math.max(...days) - Math.min(...days) > 5 || !records.every(e => ownExpense(e) > 0)) continue;
    candidates.push({name, amount:ownExpense(records[2]), kind:"review", detail:"수기 · " + category + " · 비슷한 날짜에 3개월 연속 기록"});
  }
  return candidates;
}

export function recurringView(history, entries, available, year, selectedMonth) {
  const periods = available.filter(m => m.startsWith(year + "-")).sort();
  if (!periods.length) return null;
  const full = periods.filter(m => history && Object.hasOwn(history.months, m) && m + "-01" >= history.start &&
    new Date(Date.UTC(Number(year), Number(m.slice(5)), 0)).toISOString().slice(0, 10) <= history.end);
  const month = selectedMonth ? year + "-" + selectedMonth : (full.at(-1) || periods.at(-1));
  const covered = !!history && Object.hasOwn(history.months, month);
  const items = (covered ? history.recurring || [] : []).filter(i => Object.hasOwn(i.months, month))
    .map(i => ({name:i.name, kind:i.kind, amount:i.months[month],
      detail:[i.detail, observedPattern(i.months, month)].filter(Boolean).join(" · ")}));
  items.push(...manualCandidates(entries, month, history));
  items.sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name, "ko"));
  const more = !selectedMonth && periods.at(-1) > month ? periods.at(-1) : null;
  return {month, more, items, covered, legacy:covered && history.recurring === undefined, full:full.includes(month)};
}

function section(title, rows) {
  const block = el("section", undefined, "recurring-group");
  const total = rows.reduce((n, r) => n + r.amount, 0);
  const heading = el("h4"); heading.append(el("span", title), el("strong", won(total)));
  const list = el("ul");
  for (const row of rows) {
    const li = el("li"), label = el("div");
    label.append(el("span", row.name), el("small", row.detail));
    li.append(label, el("strong", won(row.amount))); list.append(li);
  }
  block.append(heading, list);
  return block;
}

export function renderRecurring(host, history, entries, available, year, selectedMonth, chooseMonth, importFile) {
  host.replaceChildren();
  const v = recurringView(history, entries, available, year, selectedMonth);
  if (!v) return;
  const monthLabel = m => Number(m.slice(5)) + "월";
  const title = v.month.slice(0, 4) + "년 " + monthLabel(v.month);
  const note = v.full ? (selectedMonth ? "한 달 전체" : "마지막으로 한 달 전체가 집계된 달") :
    (v.covered ? "누적 자료 " + [history.start, v.month + "-01"].sort().at(-1) + " ~ " +
      [history.end, new Date(Date.UTC(Number(year), Number(v.month.slice(5)), 0)).toISOString().slice(0, 10)].sort()[0] : "가계부에 입력한 기록 기준");
  host.append(el("p", title + " · " + note, "spend-hint"));
  if (v.legacy) {
    const btn = el("button", "소비 요약 파일 선택"); btn.type = "button"; btn.addEventListener("click", importFile);
    host.append(el("p", "저장된 요약에는 결제처별 정기 지출이 없어요. 갱신된 소비 요약 파일을 선택해 주세요."), btn);
  }
  const bills = v.items.filter(i => i.kind === "bill"), review = v.items.filter(i => i.kind === "review");
  if (bills.length) host.append(section("확인된 정기 지출", bills));
  if (review.length) host.append(section("반복 출금 · 용도나 주기 확인 필요", review));
  if (!v.items.length && !v.legacy) host.append(el("p", "이 달에 확인된 정기 지출이나 반복 출금이 없어요."));
  if (v.more) {
    const button = el("button", monthLabel(v.more) + " 기록 보기 →");
    button.type = "button"; button.addEventListener("click", () => chooseMonth(v.more.slice(5)));
    host.append(button);
  }
  host.append(el("p", "결제월에 기록된 금액이에요. 대출·저축 이체와 할부 추정 건은 정기 지출 합계에서 제외해요. 일일 가계부는 같은 분류·메모로 비슷한 날짜에 3개월 연속 한 번씩 입력한 경우, 돌려받은 돈을 뺀 뒤 확인 대상으로 표시해요.", "spend-hint"));
}
