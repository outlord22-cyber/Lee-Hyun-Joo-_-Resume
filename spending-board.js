import { isSpending, beyond } from "./ledger-flows.js?v=1";
import { cloudKeys } from "./cloud-store.js?v=1";
import { el, legendRow, palette, pct, ring, won } from "./board-chart.js?v=1";
import { readPrivate, savePrivate, validDate } from "./private-board.js?v=3";
import { readExpenses, ownExpense } from "./my-space-ledger.js?v=4";

import { renderRecurring, validateRecurring } from "./recurring-spending.js?v=2";
import { spendingAdvice } from "./spending-analysis.js?v=2";

const buckets = {need:"필수 비용", flex:"줄일 수 있는 비용", review:"확인 필요"};
const prefix = "lee.resume.spending.v1/";
const categories = {"카페·간식":"카페/간식","주거·생활":"주거/생활","건강":"의료/건강","여가":"문화/여가","교육":"교육/학습"};
const encode = new TextEncoder();
const sum = items => items.reduce((total, item) => total + item.amount, 0);
export function parseHistory(raw) {
  const h=JSON.parse(raw);
  if (h?.format!=="personal-spending-summary-v1" || h.version!==1 || !validDate(h.start) ||
      !validDate(h.end) || h.start>h.end || !Array.isArray(h.groups) || h.groups.length>1000 ||
      !h.months || !h.habits || Array.isArray(h.months) || Array.isArray(h.habits)) throw Error("Invalid summary");
  const names=new Set();
  for (const group of h.groups) {
    if (!Array.isArray(group) || group.length!==3 || !group.slice(0,2).every(s=>typeof s==="string" && s.length>0 && s.length<=100) ||
        !Object.hasOwn(buckets,group[2]) || names.has(JSON.stringify(group))) throw Error("Invalid group");
    names.add(JSON.stringify(group));
  }
  const periods=Object.entries(h.months);
  if (periods.length===0 || periods.length>1200) throw Error("Invalid periods");
  let magnitude=0;
  for (const [m,rows] of periods) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(m) || m<h.start.slice(0,7) || m>h.end.slice(0,7) || !Array.isArray(rows)) throw Error("Invalid period");
    const ids=new Set();
    for (const row of rows) {
      if (!Array.isArray(row) || row.length!==3) throw Error("Invalid totals");
      const [id,amount,count]=row;
      if (!Number.isInteger(id) || id<0 || id>=h.groups.length || ids.has(id) || !Number.isSafeInteger(amount) ||
          !Number.isSafeInteger(count) || count<0 || count>1e7) throw Error("Invalid totals");
      ids.add(id);magnitude+=Math.abs(amount);
      if (!Number.isSafeInteger(magnitude)) throw Error("Invalid amount");
    }
  }
  for (const [m,counts] of Object.entries(h.habits)) {
    if (!Object.hasOwn(h.months,m) || !counts || typeof counts!=="object" || Array.isArray(counts) ||
        !Object.entries(counts).every(([k,n])=>["shopping","delivery"].includes(k) && Number.isInteger(n) && n>=0 && n<=31)) throw Error("Invalid habits");
  }
  validateRecurring(h.recurring, h.months);
  return h;
}
export async function historicalRows(history) {
  if (!history) return [];
  const rows = [];
  const keys = await Promise.all(history.groups.map(async group => {
    const digest=await crypto.subtle.digest("SHA-256",encode.encode(JSON.stringify(group)));
    return "h"+Array.from(new Uint8Array(digest), x=>x.toString(16).padStart(2,"0")).join("");
  }));
  for (const [month, entries] of Object.entries(history.months)) {
    for (const [id,amount,count] of entries) {
      const [category,detail,bucket] = history.groups[id];
      rows.push({month,id:keys[id],category,detail,bucket,amount,count});
    }
  }
  return rows;
}
export function ledgerRows(entries, history, combined) {
  return entries.filter(e => isSpending(e) && ownExpense(e) > 0 && (!combined || !history || e.date < history.start || beyond(e.date,history.end,e,history.loadedAt))).map(e => ({
    month:e.date.slice(0,7), id:"m"+(e.kind==="interest"?"대출이자":e.category)+"."+ (e.priority || "review"),
    category:e.kind==="interest"?"금융":categories[e.category] || e.category, detail:e.kind==="interest"?"이자/대출":"일일 가계부 · "+buckets[e.priority || "review"],
    bucket:e.priority || "review", amount:ownExpense(e), count:1
  }));
}
export const historyName = prefix + "history";
export const bucketPrefix = prefix + "group/";
export function rowsForPeriod(rows, year, month) {
  return rows.filter(row => row.month.startsWith(year + "-") && (!month || row.month.slice(5) === month));
}
export function effectiveBucket(row, settings) {
  return settings.get(row.id) || row.bucket;
}
export async function readBucketSettings(key) {
  const names = cloudKeys().filter(name => name.startsWith(bucketPrefix));
  const pairs = await Promise.all(names.map(async name => [name.slice(bucketPrefix.length), await readPrivate(key, name)]));
  return new Map(pairs.filter(([, value]) => Object.hasOwn(buckets, value)));
}

function grouped(rows, field) {
  const totals = new Map();
  for (const row of rows) {
    const k = row[field];
    totals.set(k,(totals.get(k)||0)+row.amount);
  }
  return [...totals].sort((a,b)=>b[1]-a[1] || String(a[0]).localeCompare(String(b[0]),"ko"));
}
const otherColor="#8b9690";
const bucketColors={need:"#286456",flex:"#a25839",review:"#697784"};
const option = (label, value) => new Option(label,value);

export async function mountSpending(panel, key, signal) {
  const get = id => panel.querySelector("#spending-"+id);
  const year=get("year"), month=get("month"), source=get("source"), bucketFilter=get("bucket");
  const status=get("status"), content=get("content"), empty=get("empty"), fileInput=get("import");
  const importPanel=get("import-panel"), controls=get("controls"), period=get("period");
  importPanel.hidden=true; controls.hidden=true; get("start-ledger").hidden=true; period.hidden=true;
  fileInput.disabled=true;
  const announce = message => {if (!signal.aborted) status.textContent = message;};
  content.hidden=true; empty.hidden=true; announce("불러오는 중…");
  let history=null, manual=[], archived=[], rows=[], settings = new Map(), revision=0;
  let previousFirstImport;
  let historyNotice="", ledgerNotice="", settingsNotice="";
  const notifyStatus = () => announce([historyNotice,ledgerNotice,settingsNotice].filter(Boolean).join(" "));
  const bucketFor = row => effectiveBucket(row, settings);
  const combined = () => source.value === "combined";
  const periodRows = () => rowsForPeriod(rows, year.value, month.value);

  function drawMonths() {
    const fragment=document.createDocumentFragment(), chosenYear=year.value;
    const totals=new Map(grouped(rows.filter(r=>r.month.startsWith(chosenYear+"-")),"month"));
    const closingMonth=history?.end.slice(0,7);
    const lastDay=closingMonth && new Date(Date.parse(closingMonth+"-01T00:00:00Z")+32*86400000);
    if (lastDay) lastDay.setUTCDate(0);
    const partial=combined() && closingMonth?.startsWith(chosenYear+"-") && history.end!==lastDay.toISOString().slice(0,10);
    for (let i=1;i<=12;i++) {
      const mm=String(i).padStart(2,"0"), period=chosenYear+"-"+mm, amount=totals.get(period);
      const btn=el("button",undefined,"month-tile");
      btn.type="button";btn.dataset.month=mm;btn.disabled=amount===undefined;
      btn.setAttribute("aria-pressed",String(month.value===mm));
      btn.setAttribute("aria-label",i+"월 "+(amount===undefined?"기록 없음":won(amount)));
      btn.append(el("span",i+"월"+(partial && closingMonth===period?"*":"")),
        el("strong",amount===undefined?"—":new Intl.NumberFormat("ko-KR",{maximumFractionDigits:1}).format(amount/10000)));
      fragment.append(btn);
    }
    fragment.append(el("small","단위 만 원"+(partial?" · * 누적 자료 "+history.end+"까지":""),"partial-note"));
    get("trend").replaceChildren(fragment);
  }

  function drawRanking(selected) {
    const ranked=grouped(selected,"category"), top=ranked.slice(0,6), rest=ranked.slice(6);
    const slices=top.map(([label,amount],i)=>({label,amount,color:palette[i]}));
    if (rest.length) slices.push({label:"나머지 분류",amount:rest.reduce((n,e)=>n+e[1],0),color:otherColor});
    const total=sum(selected), shareable=total>0 && ranked.every(([,v])=>v>=0);
    ring(get("rank-ring"),slices,"최다 지출",ranked[0]?.[0] || "",shareable);
    const nodes=ranked.map(([name,amount],i)=>legendRow((i+1)+". "+name,amount,i<6?palette[i]:otherColor,shareable?total:0));
    get("ranking").replaceChildren(...nodes.slice(0,6));
    if (rest.length) get("ranking").append(legendRow("나머지 분류 합계",slices.at(-1).amount,otherColor,shareable?total:0));
    get("ranking-rest").replaceChildren(...nodes.slice(6));get("more").hidden=!rest.length;
  }
  function drawBuckets(selected,total) {
    const values={need:0,flex:0,review:0};
    for (const r of selected) values[bucketFor(r)]+=r.amount;
    const parts=Object.entries(buckets).map(([key,label])=>({label,amount:values[key],color:bucketColors[key]}));
    const shareable=total>0 && parts.every(p=>p.amount>=0);
    const flexPct=shareable?pct(values.flex,total):"—";
    ring(get("share"),parts,"조정 가능",flexPct,shareable);
    get("legend").replaceChildren(...parts.map(p=>legendRow(p.label,p.amount,p.color,shareable?total:0)));
    for (const k of Object.keys(values)) get(k).textContent=won(values[k]);
  }
  function drawOnline(selected) {
    const shopping=selected.filter(r=>r.id.startsWith("h") && r.category==="온라인쇼핑");
    const cp=shopping.filter(r=>r.detail==="쿠팡 쇼핑");
    const amount=sum(cp),total=sum(shopping),others=total-amount,days=cp.reduce((n,r)=>n+(history?.habits[r.month]?.shopping||0),0);
    const count=cp.reduce((n,r)=>n+r.count,0);
    const parts=[{label:"쿠팡 쇼핑",amount,color:palette[0]},{label:"기타 온라인쇼핑",amount:others,color:otherColor}];
    ring(get("shop-ring"),parts,"쿠팡 비중",total>0?pct(amount,total):"—");
    get("shop-legend").replaceChildren(...(shopping.length?parts.map(p=>legendRow(p.label,p.amount,p.color)):[]));
    get("shop-text").textContent=shopping.length
      ? "쿠팡과 쿠팡(쿠페이)에서 "+count+"회, "+days+"일에 결제했어요. 쿠팡이츠와 와우 회비는 이 쇼핑 합계에서 제외해요."
      : "선택한 자료·기간에 온라인쇼핑 결제처 정보가 없어요.";
  }
  function drawAdvice(selected) {
    const annual=rows.filter(r=>r.month.startsWith(year.value+"-"));
    // The imported statement defines coverage. Manual entries alone do not prove a month is complete.
    const complete=history && combined()?Object.keys(history.months).sort().filter(m=>{
      if (!m.startsWith(year.value+"-") || m+"-01"<history.start) return false;
      const [y,mm]=m.split("-").map(Number);
      return new Date(Date.UTC(y,mm,0)).toISOString().slice(0,10)<=history.end;
    }):[];
    const advice=spendingAdvice(annual,selected,complete,month.value?year.value+"-"+month.value:"",bucketFor);
    get("coach-title").textContent=advice.title;get("coach-evidence").textContent=advice.evidence;get("coach-action").textContent=advice.action;
  }
  function drawHabits(selected) {
    const host=get("habits");host.replaceChildren();
    function metric(label,value,note) {const block=el("div");block.append(el("span",label),el("strong",value),el("small",note));host.append(block);}
    const payments=selected.reduce((n,r)=>n+r.count,0);
    metric("지출로 기록한 결제",payments.toLocaleString("ko-KR")+"건","취소·환급 행 제외");
    const periods=new Set(selected.map(r=>r.month));
    if (!history || !combined() || ![...periods].some(p=>history.months[p])) return;
    for (const [detail,k] of [["쿠팡 쇼핑","shopping"],["배달","delivery"]]) {
      const found=selected.filter(r=>r.id.startsWith("h") && r.detail===detail);
      const days=[...periods].reduce((n,p)=>n+(history.habits[p]?.[k]||0),0);
      metric(detail,won(sum(found)),days+"일에 결제 · 누적 자료");
    }
  }
  function drawItems(selected) {
    const items=get("items");items.replaceChildren();
    const samples=new Map(selected.map(r=>[r.id,r]));
    for (const [id,amount] of grouped(selected,"id")) {
      const r=samples.get(id), bucket=bucketFor(r);
      if (bucketFilter.value!=="all" && bucketFilter.value!==bucket) continue;
      const wrapper=el("div",undefined,"edit-row"),text=el("div"),select=el("select");
      text.append(el("strong",r.detail),el("small",r.category+" · "+won(amount)));
      select.dataset.id=id;select.setAttribute("aria-label",r.category+" "+r.detail+" 비용 성격");
      for (const [k,v] of Object.entries(buckets)) select.add(option(v,k));
      select.value=bucket;wrapper.append(text,select);items.append(wrapper);
    }
    if (!items.childElementCount) items.append(el("p","이 구분에 해당하는 지출이 없어요.","spend-hint"));
  }
  function draw() {
    const selected=periodRows(),total=sum(selected);
    const view = new URLSearchParams({source:source.value, year:year.value, month:month.value});
    get("goal-link").setAttribute("href", "#savings?" + view);
    const hasRows=rows.length>0;
    const hasRecords=archived.length>0 || manual.length>0;
    const firstImport=!hasRecords && !history;
    if (firstImport !== previousFirstImport) {
      previousFirstImport=firstImport;
      importPanel.open=firstImport;
      get("import-title").textContent=firstImport ? "소비 요약 불러오기" : "소비 요약 파일 관리";
    }
    importPanel.hidden=false;
    controls.hidden=!hasRecords;
    year.parentElement.hidden=!hasRows;
    month.parentElement.hidden=!hasRows;
    content.hidden=!hasRows;
    period.hidden=!hasRows;
    empty.hidden=hasRows || firstImport;
    get("start-ledger").hidden=hasRows;
    if (!hasRows) {
      empty.textContent=combined() ? "누적 분석과 가계부에 표시할 내 부담 지출이 없어요." : "이 자료에 내 부담으로 남은 가계부 지출이 없어요.";
      return;
    }
    period.textContent=year.value+"년 "+(month.value?Number(month.value)+"월":"전체 기록");
    get("net").textContent=won(total);
    drawMonths();drawRanking(selected);drawBuckets(selected,total);drawHabits(selected);drawItems(selected);
    drawAdvice(selected);drawOnline(selected);
    renderRecurring(get("recurring"), combined() ? history : null, manual.filter(isSpending), [...new Set(rows.map(r => r.month))],
      year.value, month.value, mm => {month.value=mm; draw();}, () => fileInput.click());
    const overlap=history?manual.filter(e=>isSpending(e) && e.date>=history.start && !beyond(e.date,history.end,e,history.loadedAt)).length:0;
    get("method").textContent=history && combined()
      ? "누적 자료 "+history.start+" ~ "+history.end+". 취소·환급 반영, 수입·이체와 현금영수증 누계 제외. 같은 기간의 수기 "+overlap+"건은 ‘일일 가계부만’에서 확인할 수 있어요."
      : "일일 가계부에서 실제로 돌려받은 돈을 뺀 결제월 기준이에요.";
  }
  function setMonths() {
    const previous=month.value, available=[...new Set(rows.filter(r=>r.month.startsWith(year.value+"-")).map(r=>r.month.slice(5)))].sort();
    month.replaceChildren(option("전체",""),...available.map(mm=>option(Number(mm)+"월",mm)));
    if (available.includes(previous)) month.value=previous;
    draw();
  }
  function updateRows() {
    rows=[...(combined()?archived:[]),...ledgerRows(manual,history,combined())];
    const years=[...new Set(rows.map(r=>r.month.slice(0,4)))].sort().reverse(),before=year.value;
    year.replaceChildren(...years.map(y=>option(y+"년",y)));if (years.includes(before)) year.value=before;
    setMonths();
  }
  async function refreshLedger() {
    const current=++revision;
    try {const data=await readExpenses(key);if (signal.aborted || current!==revision) return;manual=data;ledgerNotice="";}
    catch {if (signal.aborted || current!==revision) return;ledgerNotice="저장된 일일 가계부를 불러오지 못했어요.";}
    updateRows();notifyStatus();
  }
  try {
    const saved=await readPrivate(key,prefix+"history");
    if (saved) {history=parseHistory(saved);archived=await historicalRows(history);}
  } catch {if (signal.aborted) return;historyNotice="저장된 누적 자료를 열지 못했어요. 소비 요약 파일을 다시 선택해 주세요.";}
  if (signal.aborted) return;
  async function loadPrefs() {
    const loaded = await readBucketSettings(key);
    if (!signal.aborted) settings = loaded;
  }
  try {await loadPrefs();} catch {settingsNotice="저장된 비용 구분을 읽지 못해 기본 분류를 표시해요.";}
  if (signal.aborted) return;
  source.value="combined";bucketFilter.value="review";month.replaceChildren();year.replaceChildren();
  fileInput.disabled=false;
  fileInput.addEventListener("change",async event=>{
    const file=event.currentTarget.files[0];if (!file) return;
    fileInput.disabled=true;
    try {
      if (file.size>1048576) throw Error("File too large");
      const next=parseHistory(await file.text()); next.loadedAt=Date.now(); const raw=JSON.stringify(next), nextRows=await historicalRows(next);
      if (signal.aborted) return;
      try {
        await savePrivate(key,prefix+"history",raw,signal);
        historyNotice="소비 요약 파일을 내 공간에 저장했어요.";
      } catch {announce("새 자료를 저장하지 못했어요. 연결을 확인하고 다시 선택해 주세요.");return;}
      if (signal.aborted) return;
      history=next;archived=nextRows;source.value="combined";month.value="";year.value="";
      updateRows();notifyStatus();
      importPanel.open=false;
      get("title").focus({preventScroll:true});
      window.scrollTo(0,0);
    } catch {announce("소비 요약 JSON 파일의 형식이나 크기를 확인해 주세요. 기존 자료는 그대로예요.");}
    finally {fileInput.value="";fileInput.disabled=false;}
  },{signal});
  year.addEventListener("change",()=>{month.value="";setMonths();},{signal});
  month.addEventListener("change",draw,{signal});source.addEventListener("change",updateRows,{signal});
  bucketFilter.addEventListener("change",()=>drawItems(periodRows()),{signal});
  get("trend").addEventListener("click",e=>{const btn=e.target.closest("button[data-month]");if(btn){month.value=month.value===btn.dataset.month?"":btn.dataset.month;draw();}},{signal});
  get("items").addEventListener("change",async e=>{
    const select=e.target.closest("select[data-id]");if (!select) return;
    select.disabled=true;
    try {await savePrivate(key,prefix+"group/"+select.dataset.id,select.value,signal);if (signal.aborted) return;settings.set(select.dataset.id,select.value);draw();announce("비용 구분을 내 공간에 저장했어요.");}
    catch {if (!signal.aborted) {draw();announce("비용 구분을 저장하지 못했어요.");}}
  },{signal});
  window.addEventListener("storage",async e=>{
    if (e.key===prefix+"history" || e.key===null) {
      try {const raw=await readPrivate(key,prefix+"history");const next=raw?parseHistory(raw):null;
        const nextRows=await historicalRows(next);
        if (signal.aborted) return;history=next;archived=nextRows;updateRows();
      } catch {announce("변경된 누적 자료를 읽지 못했어요.");}
    }
    if (!(e.key===null || e.key.startsWith(prefix+"group/"))) return;
    try {await loadPrefs();if (!signal.aborted) draw();} catch {announce("비용 구분을 다시 불러오지 못했어요.");}
  },{signal});
  const channel=typeof BroadcastChannel==="function"?new BroadcastChannel("lee.resume.expenses.changed"):null;
  if (channel) {channel.onmessage=refreshLedger;signal.addEventListener("abort",()=>channel.close(),{once:true});}
  window.addEventListener("focus",refreshLedger,{signal});
  window.addEventListener("private-records",e=>{if(e.detail.some(k=>k.startsWith("expense/")))refreshLedger();},{signal});
  if (history) updateRows();
  await refreshLedger();
}
