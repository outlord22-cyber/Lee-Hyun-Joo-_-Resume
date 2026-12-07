import { enterPrivate, privateOrigin } from "./space-entry.js?v=2";

enterPrivate().catch(() => {
  const status = document.getElementById("gate-status");
  const link = document.createElement("a");
  link.href = privateOrigin;
  link.textContent = "내 공간 열기";
  status.replaceChildren("기존 기기 자료를 확인하지 못했어요. ", link);
});
