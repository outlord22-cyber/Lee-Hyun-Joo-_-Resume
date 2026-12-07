import { kinds, kindOf, isSpending, projectPositions } from "./ledger-flows.js?v=1";
import { readPrivate } from "./private-board.js?v=3";
import { cloudGet, cloudKeys, putCloud, writeCloud } from "./cloud-store.js?v=1";
const categories = ["식비", "카페·간식", "교통", "쇼핑", "주거·생활", "건강", "교육", "여가", "기타"];
const won = new Intl.NumberFormat("ko-KR");
const today = () => new Intl.DateTimeFormat("sv-SE", {timeZone:"Asia/Seoul"}).format(new Date());
const formatMoney = value => won.format(value) + "원";
const backupFormat = "my-space-expenses-v1";
const encoder = new TextEncoder();
function base64(data) {
  const view = new Uint8Array(data), chunks = [];
  for (let i = 0; i < view.length; i += 8192) chunks.push(String.fromCharCode(...view.subarray(i, i + 8192)));
  return btoa(chunks.join(""));
}
const bytes = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

const maxMoney = 999_999_999_999;
const maxCipherText = 2_000_000;
const isMoney = n => Number.isSafeInteger(n) && n >= 0 && n <= maxMoney;
function validDay(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const day = new Date(value + "T00:00:00Z");
  return Number.isFinite(+day) && day.toISOString().slice(0,10) === value;
}
function parseMoney(value) {
  const text = value.trim();
  if (!text) return 0;
  return /^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(text) ? Number(text.replaceAll(",", "")) : NaN;
}
const received = e => (e.reimbursements || []).reduce((sum, r) => sum + r.amount, 0);
const outstanding = e => (e.reimbursementExpected || 0) - received(e);
export const ownExpense = e => e.amount - received(e);

function validExpense(e) {
  if (!e || !validDay(e.date) || !isMoney(e.amount) || !e.amount || !categories.includes(e.category)
      || typeof e.memo !== "string" || e.memo.length > 160 || !Number.isSafeInteger(e.createdAt)
      || !(e.priority === undefined || ["need", "flex", "review"].includes(e.priority))) return false;
  if (e.kind!==undefined && !Object.hasOwn(kinds,e.kind)) return false;
  if (["saving","invest","repay","borrow","interest"].includes(e.kind) && !(typeof e.account==="string" && e.account.trim() && e.account.length<=160)) return false;
  if (!isSpending(e) && (e.reimbursementExpected || e.reimbursements?.length)) return false;
  const expected = e.reimbursementExpected === undefined ? 0 : e.reimbursementExpected;
  const receipts = e.reimbursements === undefined ? [] : e.reimbursements;
  return isMoney(expected) && expected <= e.amount && Array.isArray(receipts) &&
    receipts.every(r => r && validDay(r.date) && isMoney(r.amount) && r.amount > 0) && received(e) <= expected;
}
function cipher(id, iv) {
  return {name:"AES-GCM", iv, additionalData:encoder.encode(backupFormat + "/" + id)};
}
async function encrypt(key, record, id = crypto.randomUUID()) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(cipher(id, iv), key, encoder.encode(JSON.stringify(record)));
  const encoded = base64(data);
  if (encoded.length > maxCipherText) throw Error("Entry too large");
  return {id, iv:base64(iv), data:encoded};
}
async function decrypt(key, record) {
  if (!uuid.test(record.id) || typeof record.iv !== "string" || typeof record.data !== "string" || record.data.length > maxCipherText) throw Error("Invalid record");
  const plain = await crypto.subtle.decrypt(cipher(record.id, bytes(record.iv)), key, bytes(record.data));
  const entry = JSON.parse(new TextDecoder().decode(plain));
  if (!validExpense(entry)) throw Error("Invalid expense");
  return {...entry, id:record.id};
}
const allRecords = () => cloudKeys().filter(k=>k.startsWith("expense/")).map(k=>JSON.parse(cloudGet(k)));
export async function readExpenses(key) {
  return Promise.all(allRecords().map(r=>decrypt(key,r)));
}
export async function validateRecord(key, raw, id) {
  const row=JSON.parse(raw);
  if(row.id!==id)throw Error("id");
  await decrypt(key,row);
}
async function restore(key,file){
  const backup=JSON.parse(await file.text());
  if(backup.format!==backupFormat || !Array.isArray(backup.records))throw Error("backup");
  const additions=new Map();
  for(const row of backup.records){
    await decrypt(key,row);
    if(!cloudGet("expense/"+row.id))additions.set(row.id,{key:"expense/"+row.id,value:JSON.stringify(row),before:null,mode:"compare"});
  }
  const list=[...additions.values()];
  for(let i=0;i<list.length;i+=8)await writeCloud(list.slice(i,i+8));
  return list.length;
}
function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

export async function mountLedger(panel, key, signal) {
  const get = name => panel.querySelector("#" + name);
  const form = get("expense-form");
  const fields = form.elements;
  const month = get("expense-month");
  const message = get("expense-message");
  const backupMessage = get("backup-message");
  const day = today();
  fields.date.value = day;
  month.value = day.slice(0,7);
  for (const category of categories) fields.category.add(new Option(category, category));
  let revision = 0, entries = [], records = new Map();
  const dialog = get("settlement-dialog"), settlement = get("settlement-form");
  const payments = get("settlement-payments"), settlementStatus = get("settlement-status");
  let editing = null, original = null;
  const setKind=async()=>{
    const type=fields.kind.value, spend=type==="expense", named=["saving","invest","repay","interest","borrow"].includes(type);
    for(const field of [fields.expected,fields.category,fields.priority])field.closest("label").hidden=!spend;
    fields.account.closest("label").hidden=!named;fields.account.required=named;
    const list=get("expense-account-options");list.replaceChildren();
    if(!named)return;
    try{
      const raw=await readPrivate(key,type==="saving"?"lee.resume.savings-goal.v1":"lee.resume.finance.v1/positions");
      const base=raw?JSON.parse(raw):null, positions=type==="saving"?null:projectPositions(base,entries);
      const names=type==="saving"?[...(base?.assetSnapshot?.accounts||[]).map(x=>x.name),...entries.filter(e=>e.kind==="saving").map(e=>e.account)]:
        (type==="invest"?positions?.investments:positions?.loans)?.map(x=>x.name)||[];
      if(signal.aborted || fields.kind.value!==type)return;
      list.replaceChildren(...[...new Set(names)].map(v=>new Option(v,v)));
    }catch{ /* Manual account names can still be used. */ }
  };
  fields.kind.addEventListener("change",()=>{fields.account.value="";setKind();},{signal});
  setKind();
  function action(label, kind, entry, style) {
    const button = element("button", label, style);
    button.type = "button";
    button.dataset.id = entry.id;
    button.dataset.action = kind;
    button.setAttribute("aria-label", entry.date + " " + (entry.memo || entry.category) + " " + label);
    return button;
  }
  function draw() {
    const period = month.value;
    const visible = entries.filter(entry => entry.date.startsWith(period + "-"));
    const sum = (data, field) => data.reduce((total, e) => total + field(e), 0);
    const spending = visible.filter(isSpending);
    const gross = sum(spending, e => e.amount), returned = sum(spending, received);
    const currentDay = today();
    get("money-today").textContent = formatMoney(sum(entries.filter(e => e.date === currentDay && isSpending(e)), e => e.amount));
    get("money-period").textContent = period.replace("-", "년 ") + "월 내 부담액";
    get("money-total").textContent = formatMoney(gross - returned);
    get("money-gross").textContent = formatMoney(gross);
    get("money-received").textContent = formatMoney(returned);
    get("money-pending").textContent = formatMoney(sum(visible, outstanding));
    const deposits = sum(entries, e => (e.reimbursements || []).reduce((n, r) =>
      n + (r.date.startsWith(period + "-") ? r.amount : 0), 0));
    get("money-deposits").textContent = formatMoney(deposits);
    get("expense-count").textContent = visible.length + "건";
    get("expense-empty").hidden = visible.length !== 0;
    get("expense-stats").hidden = visible.length === 0;
    const totals = new Map();
    const list = document.createDocumentFragment();
    for (const entry of visible) {
      const own = ownExpense(entry);
      if(isSpending(entry))totals.set(entry.category, (totals.get(entry.category) || 0) + own);
      const item = element("li", undefined, "ledger-entry");
      const what = element("div");
      what.append(element("strong", entry.memo || entry.account || entry.category), element("small", entry.date + " · " + (entry.kind && entry.kind!=="expense"?kinds[entry.kind]:entry.category)));
      if (entry.reimbursementExpected) {
        what.append(element("small", "결제 " + formatMoney(entry.amount) + " · 받은 돈 " + formatMoney(received(entry)) +
          " · " + (outstanding(entry) ? "미정산 " + formatMoney(outstanding(entry)) : "정산 완료")));
      }
      const controls = element("div", undefined, "ledger-controls");
      if(kindOf(entry)==="expense")controls.append(action("정산", "settle", entry, "settlement-action"));
      controls.append(action("삭제", "delete", entry, "remove"));
      item.append(what, element("span", formatMoney(own), "ledger-value"), controls);
      list.append(item);
    }
    get("expense-list").replaceChildren(list);
    const pending = entries.filter(e => outstanding(e) > 0);
    get("expense-pending").hidden = !pending.length;
    get("expense-pending-label").textContent = "아직 받을 돈 · 전체 " + pending.length + "건 · " + formatMoney(sum(pending, outstanding));
    get("expense-pending-list").replaceChildren(...pending.map(entry => {
      const item = element("li", undefined, "ledger-entry"), what = element("div");
      what.append(element("strong", entry.memo || entry.category), element("small", entry.date));
      item.append(what, element("span", formatMoney(outstanding(entry)), "ledger-value"), action("정산", "settle", entry, "settlement-action"));
      return item;
    }));
    const totalsList = [...totals].sort((a,b) => b[1] - a[1]).map(([category,amount]) => {
      const row = element("li");
      row.append(element("span", category), element("strong", formatMoney(amount), "ledger-value"));
      return row;
    });
    get("category-totals").replaceChildren(...totalsList);
  }
  async function refresh() {
    const current = ++revision;
    const stored = allRecords();
    const result = await Promise.all(stored.map(row => decrypt(key, row)));
    if (signal.aborted || revision !== current) return;
    records = new Map(stored.map(row => [row.id, row]));
    entries = result.sort((a,b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt || b.id.localeCompare(a.id));
    draw();
  }
  try {
    if (signal.aborted) return;
    signal.addEventListener("abort", () => { entries = []; records.clear(); editing = original = null; }, {once:true});
    await refresh();
  } catch {
    message.textContent = "저장소를 열지 못했어요. 브라우저의 사이트 데이터 설정을 확인한 뒤 다시 열어 주세요.";
    return;
  }
  if (signal.aborted) return;
  for (const name of ["expense-inputs", "expense-export", "expense-import"]) get(name).disabled = false;
  const reloadView = () => refresh().catch(() => { if (!signal.aborted) message.textContent = "내역을 다시 불러오지 못했어요. 새로고침해 주세요."; });
  const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("lee.resume.expenses.changed") : null;
  if (channel) {
    channel.onmessage = reloadView;
    signal.addEventListener("abort", () => channel.close(), {once:true});
  }
  window.addEventListener("focus", reloadView, {signal});
  window.addEventListener("private-records",e=>{if(e.detail.some(k=>k.startsWith("expense/")))reloadView();},{signal});
  function changed() {
    if (signal.aborted) return;
    channel?.postMessage("changed");
    return reloadView();
  }
  month.addEventListener("change", () => { if (!month.value) month.value = today().slice(0,7); draw(); });
  form.addEventListener("input", () => { fields.amount.setCustomValidity(""); fields.expected.setCustomValidity(""); }, {signal});
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const save = get("expense-save");
    if (save.disabled) return;
    const amount = parseMoney(fields.amount.value), expected = fields.kind.value==="expense"?parseMoney(fields.expected.value):0;
    if (!isMoney(amount) || amount < 1) {
      fields.amount.setCustomValidity("1원 이상의 금액을 숫자로 입력해 주세요 (최대 12자리).");
      fields.amount.reportValidity();
      return;
    }
    if (!isMoney(expected) || expected > amount) {
      fields.expected.setCustomValidity("돌려받을 금액은 0원부터 결제 금액까지 입력해 주세요.");
      fields.expected.reportValidity();
      return;
    }
    const kind=fields.kind.value;
    const entry = {kind, account:fields.account.value.trim(), date:fields.date.value, amount,
      category:kind==="expense"?fields.category.value:"기타", priority:kind==="expense"?fields.priority.value:"need",
      memo:fields.memo.value.trim(), createdAt:Date.now(), reimbursementExpected:expected};
    if (!validExpense(entry)) { message.textContent = "날짜와 금액을 확인해 주세요."; return; }
    save.disabled = true;
    try {
      if(kind==="repay"){
        const raw=await readPrivate(key,"lee.resume.finance.v1/positions");
        const base=raw?JSON.parse(raw):null;
        const funds=projectPositions(base,entries.filter(e=>e.date<=entry.date));
        const balance=(funds?.loans||[]).filter(l=>l.name===entry.account).reduce((n,l)=>n+l.balance,0);
        if((!base || entry.date>=base.asOf) && entry.amount>balance){message.textContent="이 대출의 남은 원금 이내로 입력해 주세요. 목록에서 대출명을 확인해 주세요.";return;}
      }
      const row = await encrypt(key, entry);
      if (signal.aborted) return;
      await putCloud("expense/"+row.id,JSON.stringify(row),null);
      if (signal.aborted) return;
      fields.amount.value = fields.expected.value = fields.memo.value = "";
      fields.priority.value = "review";
      month.value = entry.date.slice(0,7);
      message.textContent = kinds[kind]+" 거래를 저장했어요.";
      await changed();
    } catch { message.textContent = "저장하지 못했어요. 연결 상태를 확인한 뒤 다시 시도해 주세요."; }
    finally { save.disabled = false; }
  });
  function addPayment(receipt) {
    const row = element("div", undefined, "receipt-fields");
    const dateLabel = element("label", "입금일"), amountLabel = element("label", "받은 금액 (원)");
    const date = element("input"), amount = element("input");
    date.type = "date";
    date.name = "receiptDate";
    date.value = receipt?.date || today();
    amount.inputMode = "numeric";
    amount.name = "receiptAmount";
    amount.placeholder = "예: 10,000";
    amount.value = receipt ? won.format(receipt.amount) : "";
    if (receipt) row.dataset.existing = "true";
    dateLabel.append(date);
    amountLabel.append(amount);
    const remove = element("button", "행 제거", "remove");
    remove.type = "button";
    remove.addEventListener("click", () => { row.remove(); get("settlement-add").focus(); });
    row.append(dateLabel, amountLabel, remove);
    payments.append(row);
    return amount;
  }
  function openSettlement(id) {
    if (get("settlement-save").disabled) return;
    editing = entries.find(e => e.id === id);
    original = records.get(id);
    if (!editing || !original) return;
    get("settlement-entry").textContent = editing.date + " · " + (editing.memo || editing.category) + " · 결제 " + formatMoney(editing.amount);
    settlement.elements.expected.value = editing.reimbursementExpected ? won.format(editing.reimbursementExpected) : "";
    settlement.elements.expected.setCustomValidity("");
    settlementStatus.textContent = "";
    payments.replaceChildren();
    for (const receipt of editing.reimbursements || []) addPayment(receipt);
    const next = addPayment();
    dialog.showModal();
    if (outstanding(editing)) next.focus();
  }
  get("settlement-add").addEventListener("click", () => addPayment().focus(), {signal});
  get("settlement-close").addEventListener("click", () => dialog.close(), {signal});
  dialog.addEventListener("cancel", event => { if (get("settlement-save").disabled) event.preventDefault(); }, {signal});
  window.addEventListener("hashchange", () => { if (dialog.open && panel.hidden) dialog.close(); }, {signal});
  function invalid(input, reason) {
    input.setCustomValidity(reason);
    input.reportValidity();
  }
  settlement.addEventListener("submit", async event => {
    event.preventDefault();
    const save = get("settlement-save");
    if (save.disabled || !editing || !original) return;
    const expectedInput = settlement.elements.expected;
    const expected = parseMoney(expectedInput.value);
    expectedInput.setCustomValidity("");
    if (!isMoney(expected) || expected > editing.amount) {
      invalid(expectedInput, "예정액은 0원부터 결제 금액까지 입력해 주세요.");
      return;
    }
    const receipts = [];
    let totalReceived = 0;
    for (const row of payments.children) {
      const date = row.querySelector('[name="receiptDate"]'), input = row.querySelector('[name="receiptAmount"]');
      date.setCustomValidity(""); input.setCustomValidity("");
      if (!input.value.trim() && !row.dataset.existing) continue;
      const amount = parseMoney(input.value);
      if (!isMoney(amount) || !amount || totalReceived + amount > editing.amount) {
        invalid(input, "받은 금액은 1원 이상이며, 입금 합계는 결제 금액을 넘을 수 없어요.");
        return;
      }
      if (!validDay(date.value) || date.value > today()) {
        invalid(date, "오늘까지 실제 입금된 날짜를 선택해 주세요.");
        return;
      }
      totalReceived += amount;
      const prior=(editing.reimbursements||[]).find(r=>r.date===date.value && r.amount===amount);
      receipts.push({date:date.value, amount, recordedAt:prior?.recordedAt||Date.now()});
    }
    const previousRecord = original;
    const {id, ...entry} = editing;
    entry.reimbursements = receipts.sort((a,b) => a.date.localeCompare(b.date));
    entry.reimbursementExpected = Math.max(expected, totalReceived);
    save.disabled = get("settlement-inputs").disabled = get("settlement-close").disabled = true;
    try {
      const next = await encrypt(key, entry, id);
      if (signal.aborted) return;
      const updated = await putCloud("expense/"+id,JSON.stringify(next),JSON.stringify(previousRecord)).then(()=>true, e=>{if(e.message==="conflict")return false;throw e;});
      if (signal.aborted) return;
      if (!updated) {
        settlementStatus.textContent = "다른 창에서 이 지출이 변경되었어요. 창을 닫고 최신 내역을 확인해 주세요.";
        await reloadView();
        return;
      }
      dialog.close();
      message.textContent = "정산을 저장하고 " + entry.date.slice(0,7) + " 결제 내역에 반영했어요.";
      await changed();
    } catch { if (!signal.aborted) settlementStatus.textContent = "정산을 저장하지 못했어요. 다시 시도해 주세요."; }
    finally { save.disabled = get("settlement-inputs").disabled = get("settlement-close").disabled = false; }
  }, {signal});
  get("expense-pending-list").addEventListener("click", event => {
    const button = event.target.closest('button[data-action="settle"]');
    if (button) openSettlement(button.dataset.id);
  }, {signal});
  get("expense-list").addEventListener("click", async event => {
    const button = event.target.closest("button[data-id]");
    if (!button) return;
    if (button.dataset.action === "settle") { openSettlement(button.dataset.id); return; }
    if (button.dataset.action !== "delete" || !window.confirm("이 지출과 연결된 정산 내역을 삭제할까요?")) return;
    try {
      await putCloud("expense/"+button.dataset.id,null,JSON.stringify(records.get(button.dataset.id)));
      message.textContent = "지출을 삭제했어요.";
      await changed();
    } catch { message.textContent = "삭제하지 못했어요. 다시 시도해 주세요."; }
  }, {signal});
  get("expense-export").addEventListener("click", async () => {
    try {
      const records = allRecords();
      if (signal.aborted) return;
      const file = new Blob([JSON.stringify({format:backupFormat, records})], {type:"application/json"});
      const link = document.createElement("a");
      link.href = URL.createObjectURL(file);
      link.download = "가계부-백업-" + today() + ".json";
      document.body.append(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 15000);
      backupMessage.textContent = records.length + "건의 백업 파일을 만들었어요.";
    } catch { backupMessage.textContent = "백업 파일을 만들지 못했어요."; }
  });
  get("expense-import").addEventListener("change", async event => {
    const input = event.currentTarget;
    const file = input.files[0];
    if (!file) return;
    input.disabled = true;
    try {
      const added = await restore(key, file);
      if (signal.aborted) return;
      backupMessage.textContent = added + "건을 추가했어요.";
      await changed();
    } catch { backupMessage.textContent = "복원하지 못했어요. 이 가계부에서 받은 백업 파일인지 확인해 주세요."; }
    finally { input.value = ""; input.disabled = false; }
  });
}
