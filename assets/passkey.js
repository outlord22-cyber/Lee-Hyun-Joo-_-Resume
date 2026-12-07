const status=document.getElementById("message"), receipt=document.getElementById("receipt"), copy=document.getElementById("copy");
async function post(path,body){
  const response=await fetch("/auth/"+path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
  const result=await response.json();if(!response.ok)throw Error(result.error||"request");return result;
}
function showReceipt(id){
  receipt.textContent=id;copy.hidden=false;
  status.textContent="패스키를 만들었어요. 이미 로그인한 기기의 ‘기기 승인’에 아래 등록 요청 번호를 입력하세요. 첫 기기는 Cloudflare 관리자가 승인해요. 번호는 24시간 동안 유효해요.";
}
copy.onclick=async()=>{try{await navigator.clipboard.writeText(receipt.textContent);copy.textContent="복사했어요";}catch{status.textContent="아래 등록 요청 번호를 길게 눌러 복사해 주세요."}};
function supported(){return window.PublicKeyCredential && PublicKeyCredential.parseCreationOptionsFromJSON && PublicKeyCredential.parseRequestOptionsFromJSON}
async function run(kind){
  if(!supported()){status.textContent="휴대폰의 Chrome·Safari 또는 노트북의 최신 브라우저에서 열어 주세요.";return;}
  const buttons=document.querySelectorAll("button");buttons.forEach(b=>b.disabled=true);
  try{
    const options=await post(kind+"/options",{});
    const key=kind==="login"
      ? await navigator.credentials.get({publicKey:PublicKeyCredential.parseRequestOptionsFromJSON(options)})
      : await navigator.credentials.create({publicKey:PublicKeyCredential.parseCreationOptionsFromJSON(options)});
    const result=await post(kind+"/finish",key.toJSON());
    if(kind==="login"){localStorage.removeItem("board.pending-receipt");location.reload();return;}
    localStorage.setItem("board.pending-receipt",result.receipt);showReceipt(result.receipt);
  }catch(e){
    status.textContent=e.message==="unapproved"?"승인된 패스키를 선택해 주세요. 새 패스키는 등록 요청 승인 후 로그인할 수 있어요.":e.name==="NotAllowedError"?"기기 인증이 취소됐거나 시간이 지났어요. 다시 시도해 주세요.":"인증을 마치지 못했어요. 연결 상태를 확인하고 다시 시도해 주세요.";
  }finally{buttons.forEach(b=>b.disabled=false);}
}
document.getElementById("register").onclick=()=>run("register");
document.getElementById("login").onclick=()=>run("login");
const pending=localStorage.getItem("board.pending-receipt");if(pending)showReceipt(pending);
