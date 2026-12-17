(()=>{
 const root=document.querySelector(".focus-choice"),list=document.querySelector("#highlights ul");
 if(!root||!list)return;
 const cards=Array.from(list.children);
 const modes={
   all:{order:[0,1,2,3],text:""},
   fab:{order:[1,2,3,0],text:"공정기술 · 웨이퍼 내 편차와 반복 재현성을 구분해 평가했습니다. TGV 식각이 멈춘 시편은 SEM으로 막힌 지점을 확인하고 온도와 퍼지 조건을 바꿔 관통했습니다."},
   equipment:{order:[0,2,1,3],text:"공정·응용 엔지니어링 · 고객사 세정 불량을 평가 장비에서 재현하고 RF 전달, 코어 온도, 코팅 상태를 비교했습니다. 개선안 검증과 제품 재납품까지 담당했습니다."}
 };
 const link=root.querySelector(".focus-link"),copy=document.querySelector(".focus-copy"),message=root.querySelector(".focus-feedback");
 const buttons=[...root.querySelectorAll("button[data-role]")];
 function display(id,write){
   if(!Object.hasOwn(modes,id))id="all";
   const mode=modes[id],url=new URL(location.href);
   if(id==="all")url.searchParams.delete("role");else url.searchParams.set("role",id);
   if(write)history.replaceState(null,"",url);
   url.hash="overview";link.href=url;message.textContent="";
   buttons.forEach(el=>el.setAttribute("aria-pressed",String(el.dataset.role===id)));
   copy.textContent=mode.text;copy.hidden=!mode.text;
   if(cards.length===4)list.append(...mode.order.map(index=>cards[index]));
 }
 buttons.forEach(el=>el.onclick=()=>display(el.dataset.role,true));
 link.onclick=async e=>{
   if(e.metaKey||e.ctrlKey||e.shiftKey)return;
   e.preventDefault();
   try{await navigator.clipboard.writeText(link.href);message.textContent="복사 완료";}
   catch{message.textContent="링크를 길게 누르거나 우클릭해 복사하세요.";}
 };
 const current=()=>display(new URLSearchParams(location.search).get("role"),false);
 current();root.hidden=false;window.addEventListener("popstate",current);
})();
