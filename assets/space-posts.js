import {cloudKeys,cloudGet,putCloud} from "./cloud-store.js?v=1";
import {readPrivate,savePrivate} from "./private-board.js?v=3";
export function mountPosts(key,signal){
 const form=document.getElementById("post-form"), list=document.getElementById("post-list"),editor=document.getElementById("post-editor"),note=document.getElementById("post-feedback");
 let editing=null,revision=0;
 async function draw(){
   const current=++revision;
   const posts=await Promise.all(cloudKeys().filter(k=>k.startsWith("post/")).map(async k=>({id:k,...JSON.parse(await readPrivate(key,k))})));
   if(signal.aborted || current!==revision)return;
   list.replaceChildren();
   for(const p of posts.sort((a,b)=>b.date.localeCompare(a.date))){
     const a=document.createElement("article"),h=document.createElement("h3"),d=document.createElement("small"),b=document.createElement("p");
     h.textContent=p.title;d.textContent=new Date(p.date).toLocaleString("ko-KR",{timeZone:"Asia/Seoul"});b.textContent=p.body;a.append(h,d,b);
     const edit=document.createElement("button"),del=document.createElement("button");edit.type=del.type="button";edit.className=del.className="secondary";edit.textContent="수정";del.textContent="삭제";
     edit.onclick=()=>{editing={...p,before:cloudGet(p.id)};editor.open=true;form.elements.title.value=p.title;form.elements.body.value=p.body;form.elements.title.focus();};
     del.onclick=async()=>{if(!confirm("이 게시글을 삭제할까요?"))return;try{await putCloud(p.id,null,cloudGet(p.id));}catch{note.textContent="삭제하지 못했어요. 최신 글을 확인해 주세요.";}};
     a.append(edit,del);list.append(a);
   }
   if(!posts.length)list.textContent="아직 작성한 글이 없어요.";
 }
 const refresh=()=>draw().catch(()=>{if(!signal.aborted)note.textContent="게시글을 읽지 못했어요.";});
 form.addEventListener("submit",async e=>{
   e.preventDefault();const title=form.elements.title.value.trim(),body=form.elements.body.value.trim(),submit=form.querySelector("button");
   if(!title||!body||submit.disabled)return;submit.disabled=true;
   try{
     if(editing && editing.before!==cloudGet(editing.id))throw Error("conflict");
     await savePrivate(key,editing?.id||"post/"+crypto.randomUUID(),JSON.stringify({date:editing?.date||new Date().toISOString(),title,body}),signal);
     if(signal.aborted)return;form.reset();editor.open=false;editing=null;note.textContent="게시글을 저장했어요.";
   }catch{note.textContent="저장하지 못했어요. 연결 상태와 최신 글을 확인해 주세요.";}finally{submit.disabled=false;}
 },{signal});
 window.addEventListener("private-records",e=>{if(e.detail.some(k=>k.startsWith("post/")))refresh();},{signal});refresh();
}
