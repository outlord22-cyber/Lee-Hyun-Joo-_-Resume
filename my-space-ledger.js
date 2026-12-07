const categories = ["식비", "카페·간식", "교통", "쇼핑", "주거·생활", "건강", "교육", "여가", "기타"];
const won = new Intl.NumberFormat("ko-KR");
const today = () => new Intl.DateTimeFormat("sv-SE", {timeZone:"Asia/Seoul"}).format(new Date());
const formatMoney = value => won.format(value) + "원";
const backupFormat = "my-space-expenses-v1";
const encoder = new TextEncoder();
const base64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const bytes = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

function validExpense(e) {
  const day = new Date(e.date + "T00:00:00Z");
  return /^\d{4}-\d{2}-\d{2}$/.test(e.date) && Number.isFinite(+day) && day.toISOString().slice(0,10) === e.date
    && Number.isSafeInteger(e.amount) && e.amount > 0 && e.amount <= 999999999999
    && categories.includes(e.category) && typeof e.memo === "string" && e.memo.length <= 160
    && (e.priority === undefined || ["need", "flex", "review"].includes(e.priority))
    && Number.isSafeInteger(e.createdAt);
}
function cipher(id, iv) {
  return {name:"AES-GCM", iv, additionalData:encoder.encode(backupFormat + "/" + id)};
}
async function encrypt(key, record) {
  const id = crypto.randomUUID();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(cipher(id, iv), key, encoder.encode(JSON.stringify(record)));
  return {id, iv:base64(iv), data:base64(data)};
}
async function decrypt(key, record) {
  if (!uuid.test(record.id) || typeof record.iv !== "string" || typeof record.data !== "string" || record.data.length > 4096) throw Error("Invalid record");
  const plain = await crypto.subtle.decrypt(cipher(record.id, bytes(record.iv)), key, bytes(record.data));
  const entry = JSON.parse(new TextDecoder().decode(plain));
  if (!validExpense(entry)) throw Error("Invalid expense");
  return {...entry, id:record.id};
}
function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("lee-hyun-joo.personal.expenses", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("expenses", {keyPath:"id"});
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
function transaction(db, mode, operation) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction("expenses", mode);
    tx.oncomplete = () => resolve(request?.result);
    tx.onabort = () => reject(tx.error || Error("Transaction aborted"));
    const request = operation(tx.objectStore("expenses"));
  });
}
const readAll = db => transaction(db, "readonly", store => store.getAll());

export async function readExpenses(key) {
  const db = await openDatabase();
  try {
    const rows = await readAll(db);
    return await Promise.all(rows.map(row => decrypt(key, row)));
  } finally { db.close(); }
}

async function restore(db, key, file) {
  const backup = JSON.parse(await file.text());
  if (backup.format !== backupFormat || !Array.isArray(backup.records)) throw Error("Unknown backup format");
  const records = new Map();
  for (const record of backup.records) {
    await decrypt(key, record);
    records.set(record.id, {id:record.id, iv:record.iv, data:record.data});
  }
  // Check membership and add missing records in a single write transaction.
  let added = 0;
  await transaction(db, "readwrite", store => {
    for (const row of records.values()) {
      const exists = store.getKey(row.id);
      exists.onsuccess = () => {
        if (exists.result === undefined) { store.add(row); added++; }
      };
    }
  });
  return added;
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
  let db, revision = 0, entries = [];
  function draw() {
    const period = month.value;
    const visible = entries.filter(entry => entry.date.startsWith(period + "-"));
    const sum = data => data.reduce((total, e) => total + e.amount, 0);
    const currentDay = today();
    get("money-today").textContent = formatMoney(sum(entries.filter(e => e.date === currentDay)));
    get("money-period").textContent = period.replace("-", "년 ") + "월 지출";
    get("money-total").textContent = formatMoney(sum(visible));
    get("expense-count").textContent = visible.length + "건";
    get("expense-empty").hidden = visible.length !== 0;
    get("expense-stats").hidden = visible.length === 0;
    const totals = new Map();
    const list = document.createDocumentFragment();
    for (const entry of visible) {
      totals.set(entry.category, (totals.get(entry.category) || 0) + entry.amount);
      const item = element("li");
      const what = element("div");
      what.append(element("strong", entry.memo || entry.category), element("small", entry.date + " · " + entry.category));
      const remove = element("button", "삭제", "remove");
      remove.type = "button";
      remove.dataset.id = entry.id;
      remove.setAttribute("aria-label", entry.date + " " + (entry.memo || entry.category) + " 지출 삭제");
      item.append(what, element("span", formatMoney(entry.amount), "ledger-value"), remove);
      list.append(item);
    }
    get("expense-list").replaceChildren(list);
    const totalsList = [...totals].sort((a,b) => b[1] - a[1]).map(([category,amount]) => {
      const row = element("li");
      row.append(element("span", category), element("strong", formatMoney(amount), "ledger-value"));
      return row;
    });
    get("category-totals").replaceChildren(...totalsList);
  }
  async function refresh() {
    const current = ++revision;
    const stored = await readAll(db);
    const result = await Promise.all(stored.map(row => decrypt(key, row)));
    if (signal.aborted || revision !== current) return;
    entries = result.sort((a,b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt || b.id.localeCompare(a.id));
    draw();
  }
  try {
    db = await openDatabase();
    if (signal.aborted) { db.close(); return; }
    signal.addEventListener("abort", () => { entries = []; db.close(); }, {once:true});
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
  function changed() {
    if (signal.aborted) return;
    channel?.postMessage("changed");
    return reloadView();
  }
  month.addEventListener("change", () => { if (!month.value) month.value = today().slice(0,7); draw(); });
  fields.amount.addEventListener("input", () => fields.amount.setCustomValidity(""));
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const save = get("expense-save");
    if (save.disabled) return;
    const rawAmount = fields.amount.value.trim();
    const amount = Number(rawAmount.replaceAll(",", ""));
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(rawAmount) || amount < 1 || amount > 999999999999) {
      fields.amount.setCustomValidity("1원 이상의 금액을 숫자로 입력해 주세요 (최대 12자리).");
      fields.amount.reportValidity();
      return;
    }
    const entry = {date:fields.date.value, amount, category:fields.category.value, priority:fields.priority.value, memo:fields.memo.value.trim(), createdAt:Date.now()};
    if (!validExpense(entry)) { message.textContent = "날짜와 금액을 확인해 주세요."; return; }
    save.disabled = true;
    try {
      const row = await encrypt(key, entry);
      if (signal.aborted) return;
      await transaction(db, "readwrite", store => store.add(row));
      if (signal.aborted) return;
      fields.amount.value = fields.memo.value = "";
      fields.priority.value = "review";
      month.value = entry.date.slice(0,7);
      message.textContent = "지출을 저장했어요.";
      await changed();
    } catch { message.textContent = "저장하지 못했어요. 기기의 저장 공간을 확인한 뒤 다시 시도해 주세요."; }
    finally { save.disabled = false; }
  });
  get("expense-list").addEventListener("click", async event => {
    const button = event.target.closest("button[data-id]");
    if (!button || !window.confirm("이 지출 한 건을 삭제할까요?")) return;
    try {
      await transaction(db, "readwrite", store => store.delete(button.dataset.id));
      message.textContent = "지출을 삭제했어요.";
      await changed();
    } catch { message.textContent = "삭제하지 못했어요. 다시 시도해 주세요."; }
  });
  get("expense-export").addEventListener("click", async () => {
    try {
      const records = await readAll(db);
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
      const added = await restore(db, key, file);
      if (signal.aborted) return;
      backupMessage.textContent = added + "건을 추가했어요.";
      await changed();
    } catch { backupMessage.textContent = "복원하지 못했어요. 이 가계부에서 받은 백업 파일인지 확인해 주세요."; }
    finally { input.value = ""; input.disabled = false; }
  });
}
