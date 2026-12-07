import { mountFinance, selectFinanceTab } from "./finance-board.js?v=3";
import { mountSavings } from "./savings-board.js?v=3";
import { mountLedger } from "./my-space-ledger.js?v=3";

import { mountSpending } from "./spending-board.js?v=6";

(() => {
  const id = value => document.getElementById(value);
  const workspace = id("workspace");
  const pageTitle = document.title;
  const storageName = "lee-hyun-joo.resume.my-space.sheet.v1";
  const from64 = value => Uint8Array.from(atob(value), c => c.charCodeAt(0));
  const to64 = value => btoa(String.fromCharCode(...new Uint8Array(value)));
  const utf8 = new TextEncoder();
  let generation = 0;
  let boardSession;

  // The public page contains a wrapped random key. Only the unwrapped key can read a saved shortcut.
  async function openKey(pin) {
    const material = await crypto.subtle.importKey("raw", utf8.encode(pin), "PBKDF2", false, ["deriveKey"]);
    const wrappingKey = await crypto.subtle.deriveKey({
      name: "PBKDF2", hash: "SHA-256", iterations: 600000, salt: from64("HuTQjqq3mAZKF2kaS216ig==")
    }, material, {name: "AES-GCM", length: 256}, false, ["unwrapKey"]);
    return crypto.subtle.unwrapKey(
      "raw", from64("7FfSVlYxd2MukPm44xei6vBDzVxo4pk96ZT7+Ll4TVMy8TRNWANGd+DbMpN64uXz"),
      wrappingKey, {name: "AES-GCM", iv: from64("ZDE7hX2wTYcuF9Nb")},
      {name: "AES-GCM"}, false, ["encrypt", "decrypt"]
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
    workspace.replaceChildren();
    id("gate").hidden = false;
    id("pin").value = "";
    id("gate-status").textContent = "";
    id("unlock").disabled = !window.crypto?.subtle;
  }
  async function showBoard(key, visit) {
    workspace.replaceChildren(id("board-template").content.cloneNode(true));
    id("gate").hidden = true;
    boardSession = new AbortController();
    const signal = boardSession.signal;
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
        workspace.querySelector(".money-board-link").focus();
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
    id("lock").addEventListener("click", () => { lock(); id("pin").focus(); });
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
  window.addEventListener("pagehide", lock);
  window.addEventListener("pageshow", event => { if (event.persisted) lock(); });
  id("unlock-form").addEventListener("submit", async event => {
    event.preventDefault();
    if (id("unlock").disabled) return;
    const visit = generation;
    const pin = id("pin");
    id("unlock").disabled = true;
    id("gate-status").textContent = "확인 중…";
    let key;
    try { key = await openKey(pin.value); }
    catch {
      if (visit !== generation) return;
      pin.value = "";
      id("gate-status").textContent = "비밀번호를 다시 확인해 주세요.";
      id("unlock").disabled = false;
      pin.focus();
      return;
    }
    if (visit !== generation) return;
    pin.value = "";
    id("gate-status").textContent = "";
    await showBoard(key, visit);
  });
})();
