const send=(name,body)=>fetch("/auth/"+name,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
const form=document.getElementById("approve"), note=document.getElementById("status");
form.onsubmit=async e=>{
  e.preventDefault();
  try{
    const response=await send("approve",{receipt:form.elements.receipt.value.trim()});
    note.textContent=response.ok?"기기를 승인했어요. 새 기기에서 패스키로 로그인해 주세요.":"유효한 등록 요청 번호인지 확인해 주세요.";
    if(response.ok)form.reset();
  }catch{note.textContent="연결 상태를 확인한 뒤 다시 시도해 주세요.";}
};
document.getElementById("logout").onclick=async()=>{try{if((await send("logout",{})).ok)location.replace("/");}catch{note.textContent="로그아웃하지 못했어요. 다시 시도해 주세요.";}};
