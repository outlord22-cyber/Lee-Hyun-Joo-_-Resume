import { readExpenses } from "./my-space-ledger.js?v=2";

const buckets = {need:"필수 비용", flex:"줄일 수 있는 비용", review:"확인 필요"};
const prefix = "lee.resume.spending.v1/";
const categories = {"카페·간식":"카페/간식","주거·생활":"주거/생활","건강":"의료/건강","여가":"문화/여가","교육":"교육/학습"};
const won = n => new Intl.NumberFormat("ko-KR").format(n) + "원";
const encode = new TextEncoder();
const decode = new TextDecoder();
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
function b64(data) {
  const view=new Uint8Array(data), chunks=[];
  for (let i=0;i<view.length;i+=8192) chunks.push(String.fromCharCode(...view.subarray(i,i+8192)));
  return btoa(chunks.join(""));
}
const sum = items => items.reduce((total, item) => total + item.amount, 0);
function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}

async function savePrivate(key, name, value, signal) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:encode.encode(prefix+name)},key,encode.encode(value));
  if (!signal.aborted) localStorage.setItem(prefix+name, JSON.stringify([b64(iv),b64(data)]));
}
async function readPrivate(key, name) {
  const raw = localStorage.getItem(prefix+name);
  if (!raw) return null;
  const [iv,cipher] = JSON.parse(raw);
  return decode.decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:bytes(iv),additionalData:encode.encode(prefix+name)},key,bytes(cipher)));
}
function validDate(s) {
  if (typeof s!=="string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const date=new Date(s+"T00:00:00Z");
  return Number.isFinite(+date) && date.toISOString().slice(0,10)===s;
}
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
  return h;
}
async function historicalRows(history) {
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
  return entries.filter(e => !combined || !history || e.date < history.start || e.date > history.end).map(e => ({
    month:e.date.slice(0,7), id:"m"+e.category+"."+ (e.priority || "review"),
    category:categories[e.category] || e.category, detail:"일일 가계부 · "+buckets[e.priority || "review"],
    bucket:e.priority || "review", amount:e.amount, count:1
  }));
}
function grouped(rows, field) {
  const totals = new Map();
  for (const row of rows) {
    const k = row[field];
    totals.set(k,(totals.get(k)||0)+row.amount);
  }
  return [...totals].sort((a,b)=>b[1]-a[1] || String(a[0]).localeCompare(String(b[0]),"ko"));
}
const option = (label, value) => new Option(label,value);

export async function mountSpending(panel, key, signal) {
  const get = id => panel.querySelector("#spending-"+id);
  const year=get("year"), month=get("month"), source=get("source"), bucketFilter=get("bucket");
  const status=get("status"), content=get("content"), empty=get("empty"), fileInput=get("import");
  fileInput.disabled=true;
  const announce = message => {if (!signal.aborted) status.textContent = message;};
  content.hidden=true; empty.hidden=true; announce("불러오는 중…");
  let history=null, manual=[], archived=[], rows=[], settings = new Map(), revision=0;
  let historyNotice="", ledgerNotice="", settingsNotice="";
  const notifyStatus = () => announce([historyNotice,ledgerNotice,settingsNotice].filter(Boolean).join(" "));
  const effectiveBucket = row => settings.get(row.id) || row.bucket;
  const combined = () => source.value === "combined";
  const periodRows = () => rows.filter(r => r.month.startsWith(year.value+"-") && (!month.value || r.month.endsWith("-"+month.value)));

  function drawMonths() {
    const trend=get("trend"), fragment=document.createDocumentFragment();
    const totals=new Map(grouped(rows.filter(r=>r.month.startsWith(year.value+"-")),"month"));
    const high=Math.max(1,...Array.from(totals.values(),Math.abs));
    const lastDay = history && new Date(history.end+"T00:00:00Z");
    const lastIsPartial = lastDay && new Date(Date.UTC(lastDay.getUTCFullYear(),lastDay.getUTCMonth()+1,0)).getUTCDate()!==lastDay.getUTCDate();
    const partial = combined() && lastIsPartial && history.end.slice(0,4)===year.value;
    for (let i=1;i<=12;i++) {
      const mm=String(i).padStart(2,"0"), period=year.value+"-"+mm, amount=totals.get(period);
      const button=el("button",undefined,"month-bar");button.type="button";button.dataset.month=mm;button.disabled=amount===undefined;
      const partialMonth=partial && history.end.startsWith(period);
      if (partialMonth) button.classList.add("partial");
      button.setAttribute("aria-pressed",String(month.value===mm));
      button.setAttribute("aria-label",i+"월 "+(amount===undefined?"기록 없음":won(amount)));button.title=button.getAttribute("aria-label");
      const plot=el("span",undefined,"bar-plot"),fill=el("span",undefined,"bar-fill");
      fill.style.height=(amount===undefined?0:Math.max(2,Math.abs(amount)/high*100))+"%";plot.append(fill);
      const man=amount===undefined?"—":new Intl.NumberFormat("ko-KR",{maximumFractionDigits:1}).format(amount/10000);
      button.append(el("span",man,"bar-amount"),plot,el("span",i+"월"+(partialMonth?"*":"")));fragment.append(button);
    }
    fragment.append(el("small","금액 단위 만 원"+(partial?" · * 누적 자료는 "+history.end+"까지 집계":"") ,"partial-note"));
    trend.replaceChildren(fragment);
  }
  function drawRanking(selected) {
    const ranked=grouped(selected,"category");
    const scale=Math.max(1,...ranked.map(([,v])=>Math.abs(v)));
    const nodes=ranked.map(([label,amount],i)=>{
      const li=el("li"),top=el("div",undefined,"rank-top");
      top.append(el("span",(i+1)+". "+label),el("strong",won(amount)));
      const track=el("div",undefined,"rank-track"),fill=el("div",undefined,"rank-fill");
      fill.style.width=(Math.abs(amount)*100/scale)+"%";track.append(fill);li.append(top,track);return li;
    });
    get("ranking").replaceChildren(...nodes.slice(0,6));get("ranking-rest").replaceChildren(...nodes.slice(6));get("more").hidden=nodes.length<=6;
  }
  function drawBuckets(selected,total) {
    const values=Object.fromEntries(Object.keys(buckets).map(k=>[k,0]));
    for (const row of selected) values[effectiveBucket(row)]+=row.amount;
    const chart=get("share"),legend=get("legend");chart.replaceChildren();legend.replaceChildren();
    const canSplit=total>0 && Object.values(values).every(n=>n>=0);
    chart.hidden=!canSplit;
    for (const [k,name] of Object.entries(buckets)) {
      const v=values[k], pct=total>0?v/total*100:null;
      get(k).textContent=won(v);
      if (canSplit) {
        const bar=el("span",undefined,k);bar.style.width=pct+"%";chart.append(bar);
      }
      const line=el("li",undefined,"legend-row"),label=el("span");
      label.append(el("i",undefined,"dot "+k),document.createTextNode(name));
      line.append(label,el("strong",won(v)+(canSplit?" · "+pct.toFixed(1)+"%":"")));legend.append(line);
    }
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
      const r=samples.get(id), bucket=effectiveBucket(r);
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
    content.hidden=rows.length===0;empty.hidden=rows.length>0;
    empty.textContent="표시할 기록이 없어요. 개인용 소비 요약 파일을 선택하거나 일일 가계부에 지출을 입력해 주세요.";
    get("period").textContent=year.value?year.value+"년 "+(month.value?Number(month.value)+"월":"전체 기록"):"소비 기록";
    get("net").textContent=won(total);
    drawMonths();drawRanking(selected);drawBuckets(selected,total);drawHabits(selected);drawItems(selected);
    const overlap=history?manual.filter(e=>e.date>=history.start && e.date<=history.end).length:0;
    get("method").textContent=history && combined()
      ? "누적 자료 "+history.start+" ~ "+history.end+". 취소·환급 반영, 수입·이체와 현금영수증 누계 제외. 같은 기간의 수기 "+overlap+"건은 ‘일일 가계부만’에서 확인할 수 있어요."
      : "현재 기기에 기록한 일일 가계부 지출 기준이에요.";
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
    catch {if (signal.aborted || current!==revision) return;ledgerNotice="이 기기의 일일 가계부를 불러오지 못했어요.";}
    updateRows();notifyStatus();
  }
  try {
    const saved=await readPrivate(key,"history");
    if (saved) {history=parseHistory(saved);archived=await historicalRows(history);}
  } catch {if (signal.aborted) return;historyNotice="저장된 누적 자료를 열지 못했어요. 소비 요약 파일을 다시 선택해 주세요.";}
  if (signal.aborted) return;
  async function loadPrefs() {
    const names=Object.keys(localStorage).filter(n=>n.startsWith(prefix+"group/"));
    const pairs=await Promise.all(names.map(async n=>[n.slice((prefix+"group/").length),await readPrivate(key,n.slice(prefix.length))]));
    if (!signal.aborted) settings=new Map(pairs.filter(([,v])=>Object.hasOwn(buckets,v)));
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
      const raw=await file.text(), next=parseHistory(raw), nextRows=await historicalRows(next);
      if (signal.aborted) return;
      try {
        await savePrivate(key,"history",raw,signal);
        historyNotice="소비 요약 파일을 이 브라우저에 저장했어요.";
      } catch {historyNotice="자료를 열었지만 이 브라우저에 저장하지 못했어요. 다음에 파일을 다시 선택해 주세요.";}
      if (signal.aborted) return;
      history=next;archived=nextRows;source.value="combined";month.value="";year.value="";
      updateRows();notifyStatus();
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
    try {await savePrivate(key,"group/"+select.dataset.id,select.value,signal);if (signal.aborted) return;settings.set(select.dataset.id,select.value);draw();announce("비용 구분을 이 브라우저에 저장했어요.");}
    catch {if (!signal.aborted) {draw();announce("비용 구분을 저장하지 못했어요.");}}
  },{signal});
  window.addEventListener("storage",async e=>{
    if (e.key===prefix+"history" || e.key===null) {
      try {const raw=await readPrivate(key,"history");const next=raw?parseHistory(raw):null;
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
  await refreshLedger();
}
