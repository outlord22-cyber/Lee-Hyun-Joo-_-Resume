import { mountFinance, selectFinanceTab } from "./finance-board.js?v=4";
import { mountSavings } from "./savings-board.js?v=5";
import { mountLedger, validateRecord } from "./my-space-ledger.js?v=4";

import { mountSpending } from "./spending-board.js?v=8";

import { awaitingImport, refreshCloud, resetCloud, writeCloud, cloudGet } from "./cloud-store.js?v=1";
import { enterPrivate, migratePrivate, privateOrigin } from "./space-entry.js?v=1";
import { endpoint, enter, configure } from "./board-access.js";
import { mountPosts } from "./space-posts.js?v=1";
import { readPrivate } from "./private-board.js?v=3";
(async () => {
  try{if(!await enterPrivate())return;}
  catch{
    const status=document.getElementById("gate-status");status.textContent="기존 기록을 옮기지 못했어요. 기존 기기의 자료는 보존돼요. ";
    const a=document.createElement("a");a.href=privateOrigin;a.textContent="내 공간 열기";status.append(a);return;
  }
  const id = value => document.getElementById(value);
  const workspace = id("workspace");
  const pageTitle = document.title;
  const storageName = "lee-hyun-joo.resume.my-space.sheet.v1";
  const from64 = value => Uint8Array.from(atob(value), c => c.charCodeAt(0));
  const to64 = value => btoa(String.fromCharCode(...new Uint8Array(value)));
  const utf8 = new TextEncoder();
  let generation = 0;
  let boardSession;

  // The owner receives the legacy envelope only during the initial password change.
  async function legacyKey(pin,envelope) {
    const material = await crypto.subtle.importKey("raw", utf8.encode(pin), "PBKDF2", false, ["deriveKey"]);
    const wrappingKey = await crypto.subtle.deriveKey({
      name: "PBKDF2", hash: "SHA-256", iterations: 600000, salt: from64(envelope.salt)
    }, material, {name: "AES-GCM", length: 256}, false, ["unwrapKey"]);
    return crypto.subtle.unwrapKey(
      "raw", from64(envelope.wrapped),
      wrappingKey, {name: "AES-GCM", iv: from64(envelope.iv)},
      {name: "AES-GCM"}, true, ["encrypt", "decrypt"]
    );
  }
  function sheetAddress(raw) {
    try {
      const url = new URL(raw);
      if (url.origin !== "https://docs.google.com" || url.username || url.password) return null;
      const match = url.pathname.match(/^\/spreadsheets\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]{10,})(?:\/|$)/);
      return match ? "https://docs.google.com/spreadsheets/d/" + match[1] + "/edit" : null;
    } catch { return null; }
  }
  async function seal(key, url) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt({name: "AES-GCM", iv}, key, utf8.encode(url));
    return JSON.stringify({iv: to64(iv), data: to64(data)});
  }
  function lock() {
    document.title = pageTitle;
    generation++;
    boardSession?.abort();
    boardSession = null;
    resetCloud();
    document.getElementById("private-side-tabs")?.remove();
    workspace.replaceChildren();
    id("gate").hidden = false;
    id("pin").value = "";
    id("legacy-pin").value = "";
    id("confirm-password").value = "";
    id("gate-status").textContent = "";
    id("unlock").disabled = !window.crypto?.subtle;
  }
  async function showBoard(key, visit) {
    workspace.replaceChildren(id("board-template").content.cloneNode(true));
    id("gate").hidden = true;
    boardSession = new AbortController();
    const signal = boardSession.signal;
    const tabs=id("space-tabs");
    const side=tabs.cloneNode(true);side.id="private-side-tabs";side.className="private-subnav";side.setAttribute("aria-label","내 공간 하위 게시판");
    const parent=document.querySelector('nav[aria-label="개인 게시판"]');
    if(parent){parent.querySelector("a").setAttribute("href","#home");parent.append(side);}
    mountPosts(key,signal);
    const showSync=()=>{
      id("space-sync").textContent="계정에 저장됨";
      id("migration-note").hidden=!awaitingImport;
    };
    const sync=async()=>{
      try{await refreshCloud();if(!signal.aborted)showSync();}
      catch{if(!signal.aborted)id("space-sync").textContent="동기화 대기 중 · 네트워크 연결을 확인해 주세요.";}
    };
    window.addEventListener("focus",sync,{signal});
    document.addEventListener("visibilitychange",()=>{if(!document.hidden)sync();},{signal});
    const timer=setInterval(()=>{if(!document.hidden)sync();},15000);
    signal.addEventListener("abort",()=>clearInterval(timer),{once:true});
    window.addEventListener("private-records",event=>{
      for(const name of event.detail)if(name.startsWith("lee.resume."))window.dispatchEvent(new StorageEvent("storage",{key:name}));
    },{signal});
    showSync();
    history.replaceState(null,"",location.pathname+"#home");
    let ledgerMounted = false;
    let activeAnalysis;
    let activeSection;
    signal.addEventListener("abort", () => activeAnalysis?.abort(), {once:true});
    function showSection() {
      const panels = {spending:"소비분석", money:"가계부", finance:"투자·대출 분석", savings:"1억 모으기"};
      const route = location.hash.slice(1);
      const inFinance = ["finance", "finance/invest", "finance/loans"].includes(route);
      const section = inFinance ? "finance" : route.split("?", 1)[0];
      const inBoard = Object.hasOwn(panels, section);
      const selected=inFinance?(route==="finance/loans"?"finance/loans":"finance/invest"):(inBoard?section:"home");
      for(const link of [...tabs.children,...side.children]){
        if(link.hash==="#"+selected)link.setAttribute("aria-current","page");else link.removeAttribute("aria-current");
      }
      document.title = inBoard ? panels[section] + " | 내 공간" : pageTitle;
      id("space-home").hidden = inBoard;
      for (const name of Object.keys(panels)) id(name+"-panel").hidden = name !== section;
      if (inFinance) {
        const tab = route === "finance/loans" ? "loans" : "invest";
        selectFinanceTab(id("finance-panel"),tab);
        document.title = (tab === "loans" ? "대출" : "투자") + " | 투자·대출 분석 | 내 공간";
        if (activeSection === section) {
          id("finance-"+tab+"-tab").focus();
          return;
        }
      }
      activeAnalysis?.abort();
      activeSection = section;
      const analysisBoards = {spending:mountSpending, finance:mountFinance, savings:mountSavings};
      if (Object.hasOwn(analysisBoards, section)) {
        activeAnalysis = new AbortController();
        analysisBoards[section](id(section+"-panel"), key, activeAnalysis.signal);
        if (!inFinance) {
          id(section+"-title").focus({preventScroll:true});
          window.scrollTo(0,0);
        } else {
          id("finance-title").focus();
        }
      } else if (section === "money") {
        if (!ledgerMounted) {
          ledgerMounted = true;
          mountLedger(id("money-panel"), key, signal);
        }
        id("money-title").focus();
      } else {
        id("space-board-title").focus({preventScroll:true});
      }
    }
    window.addEventListener("hashchange", showSection, {signal});
    showSection();
    const input = id("sheet-url");
    const feedback = id("status");
    function display(url) {
      id("setup").hidden = Boolean(url);
      id("connected").hidden = !url;
      id("instructions").open = !url;
      if (url) id("open-sheet").href = url;
      else id("open-sheet").removeAttribute("href");
    }
    id("lock").addEventListener("click", async () => {
      lock();
      id("unlock").disabled=true;
      try { await endpoint("logout",{}); }
      catch { id("gate-status").textContent="화면을 잠갔어요. 연결을 복구한 뒤 로그아웃을 다시 확인해 주세요."; }
      finally { id("unlock").disabled=false; id("pin").focus(); }
    });
    let url = null;
    try {
      const raw = localStorage.getItem(storageName);
      if (raw) {
        url = sheetAddress(raw);
        if (url) {
          // Upgrade the previous version's plain URL in place.
          const protectedValue = await seal(key, url);
          if (localStorage.getItem(storageName) === raw) localStorage.setItem(storageName, protectedValue);
        } else {
          const record = JSON.parse(raw);
          const bytes = await crypto.subtle.decrypt({name:"AES-GCM", iv:from64(record.iv)}, key, from64(record.data));
          url = sheetAddress(new TextDecoder().decode(bytes));
          if (!url) throw new Error("Invalid stored shortcut");
        }
      }
    } catch {
      feedback.textContent = "저장된 바로가기를 확인하지 못했어요. 필요하면 시트 주소를 다시 연결해 주세요.";
    }
    if (visit !== generation) return;
    display(url);
    input.addEventListener("input", () => input.setCustomValidity(""));
    id("connect-form").addEventListener("submit", async event => {
      event.preventDefault();
      const address = sheetAddress(input.value.trim());
      if (!address) {
        input.setCustomValidity("Google 스프레드시트의 주소를 붙여 넣어 주세요.");
        input.reportValidity();
        return;
      }
      const submit = event.currentTarget.querySelector("button");
      submit.disabled = true;
      let message = "이 기기에 연결했어요.";
      try {
        const value = await seal(key, address);
        if (visit !== generation) return;
        localStorage.setItem(storageName, value);
      } catch { message = "이 기기에 저장하지 못했어요. 지금은 시트를 열 수 있어요."; }
      if (visit !== generation) return;
      submit.disabled = false;
      input.value = "";
      display(address);
      feedback.textContent = message;
      id("open-sheet").focus();
    });
    id("remove").addEventListener("click", () => {
      try { localStorage.removeItem(storageName); }
      catch { feedback.textContent = "저장된 주소를 지우지 못했어요. 브라우저의 사이트 데이터를 확인해 주세요."; return; }
      display(null);
      feedback.textContent = "바로가기를 지웠어요. 시트는 내 드라이브에 있어요.";
      input.focus();
    });
  }
  lock();
  if (!window.crypto?.subtle) {
    id("gate-status").textContent = "최신 브라우저에서 HTTPS 주소로 열어 주세요.";
    return;
  }
  let config;
  async function loadGate() {
    try {
      config=await endpoint("config");
      const setup=!config.configured && config.canSetup;
      id("gate-title").textContent=config.configured?"가계부 로그인":"가계부 비밀번호 설정";
      id("unlock-form").hidden=!config.configured && !setup;
      id("setup-pair").hidden=config.configured || setup;
      id("legacy-field").hidden=id("confirm-field").hidden=!setup;
      id("legacy-pin").required=id("confirm-password").required=setup;
      id("pin").minLength=setup?15:1;
      id("pin").autocomplete=setup?"new-password":"current-password";
      id("password-label").textContent=setup?"새 가계부 비밀번호 (15자 이상)":"가계부 비밀번호";
      id("unlock").textContent=setup?"비밀번호 설정하고 열기":"들어가기";
      id("unlock").disabled=false;
      id("gate-status").textContent="";
    } catch { id("gate-status").textContent="로그인 화면을 불러오지 못했어요. 새로고침해 주세요."; }
  }
  id("request-setup").addEventListener("click",async()=>{
    try {
      const {receipt}=await endpoint("setup-request",{});
      id("setup-receipt").textContent="설정 요청 번호 "+receipt;
      id("check-setup").hidden=false;
    } catch { id("gate-status").textContent="요청을 만들지 못했어요. 잠시 후 다시 확인해 주세요."; }
  });
  id("check-setup").addEventListener("click",async()=>{
    await loadGate();
    if(config && !config.configured && !config.canSetup)id("gate-status").textContent="설정 요청 승인을 기다리고 있어요.";
  });
  await loadGate();
  window.addEventListener("pagehide", lock);
  window.addEventListener("pageshow", event => { if (event.persisted) {lock();loadGate();} });
  id("unlock-form").addEventListener("submit", async event => {
    event.preventDefault();
    if (id("unlock").disabled) return;
    const visit = generation;
    const pin = id("pin");
    id("unlock").disabled = true;
    id("gate-status").textContent = "확인 중…";
    let key;
    try {
      if(config.configured) {
        key=await enter(pin.value,config.salt);
      } else {
        if(pin.value!==id("confirm-password").value)throw Error("confirmation");
        let old;
        if(!config.legacy)throw Error("not-ready");
        try {old=await legacyKey(id("legacy-pin").value,config.legacy);} catch {throw Error("legacy-pin");}
        key=await configure(pin.value,old);
        id("legacy-pin").value=id("confirm-password").value="";
        await loadGate();
      }
    } catch(error) {
      if (visit !== generation) return;
      const messages={credentials:"가계부 비밀번호를 확인해 주세요.",confirmation:"새 비밀번호를 두 칸에 똑같이 입력해 주세요.",
        "legacy-pin":"기존 게시판 번호 4자리를 확인해 주세요.",throttled:"로그인 시도가 많아요. 10분 뒤 다시 시도해 주세요.",
        "not-ready":"기존 자료 연결을 준비 중이에요. 잠시 후 새로고침해 주세요.",owner:"이 브라우저의 설정 승인을 먼저 확인해 주세요.",configured:"이미 설정된 비밀번호로 로그인해 주세요."};
      if (error.message==="configured" || error.message==="owner") await loadGate();
      id("gate-status").textContent=messages[error.message]||"가계부에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.";
      id("unlock").disabled=false;
      return;
    }
    if (visit !== generation) return;
    pin.value = "";
    id("gate-status").textContent = "";
    try{
      await refreshCloud();
      if(visit!==generation)return;
      await migratePrivate(writeCloud,async(name,value)=>{
        if(name.startsWith("expense/")){await validateRecord(key,value,name.slice(8));return value;}
        const [iv,data]=JSON.parse(value);
        const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:from64(iv),additionalData:utf8.encode(name)},key,from64(data));
        if(name==="lee.resume.spending.v1/history"){
          const old=JSON.parse(new TextDecoder().decode(plain)),fresh=JSON.parse(await readPrivate(key,name)||"null");
          if(!old.recurring && fresh?.recurring && old.start===fresh.start && old.end===fresh.end &&
            JSON.stringify(old.months)===JSON.stringify(fresh.months) && JSON.stringify(old.groups)===JSON.stringify(fresh.groups))return cloudGet(name);
        }
        return value;
      });
      if(visit!==generation)return;
      if(new URLSearchParams(location.search).get("next")==="transfer"){location.replace("/transfer.html");return;}
      await showBoard(key, visit);
    }catch{
      if(visit!==generation)return;
      id("gate-status").textContent="계정 자료를 불러오지 못했어요. 연결 상태를 확인하고 다시 열어 주세요.";
      id("unlock").disabled=false;
    }
  });
})();
