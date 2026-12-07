const form = document.querySelector("#import");
const result = document.querySelector("#result");
form.addEventListener("submit", async event => {
  event.preventDefault();
  const file = form.querySelector("input").files[0];
  if (!file) return;
  const submit = form.querySelector("button");
  submit.disabled = true;
  result.textContent = "기록을 옮기고 확인하는 중이에요.";
  try {
    const text = await file.text();
    const source = JSON.parse(text);
    if (!source.rows || typeof source.rows !== "object" || Array.isArray(source.rows)) throw Error("format");
    const upload = await fetch("/api/import", {method:"PUT", headers:{"Content-Type":"application/json"}, body:text});
    if (upload.status === 400) throw Error("format");
    if (upload.status !== 201 && upload.status !== 409) throw Error("network");
    const response = await fetch("/api/records", {cache:"no-store"});
    if (!response.ok) throw Error("network");
    const stored = await response.json();
    const entries = Object.entries(source.rows);
    if (entries.length !== Object.keys(stored.rows).length || entries.some(([key, value]) => !Object.hasOwn(stored.rows, key) || stored.rows[key] !== value)) {
      result.textContent = "기존 파일과 저장소의 기록이 달라요. 자동 덮어쓰기를 중단했어요.";
      return;
    }
    const active = entries.filter(([,value]) => value !== null);
    const count = prefix => active.filter(([key]) => key.startsWith(prefix)).length;
    result.textContent = "원본과 모든 기록이 일치해요. 가계부 " + count("expense/") + "건, 게시글 " + count("post/") + "건, 분석 자료 " + count("lee.resume.") + "건이에요.";
  } catch (error) {
    result.textContent = error instanceof SyntaxError || error.message === "format"
      ? "전체 기록 파일인지 확인해 주세요."
      : "기록을 확인하지 못했어요. 로그인과 연결 상태를 확인한 뒤 같은 파일로 다시 시도해 주세요.";
  } finally {
    submit.disabled = false;
  }
});
