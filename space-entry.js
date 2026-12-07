const publicPage="https://outlord22-cyber.github.io/Lee-Hyun-Joo-_-Resume/my-space.html";
export const privateOrigin="https://hyunjoo-private-boards.outlord22.workers.dev";
const previousOrigin="https://hyunjoo-private-boards.outgoinglatte8.chatgpt.site";
const targetKey="space.transfer.destination";
const pending="space.transfer.pending", session="space.transfer.session", done="space.transfer.done";
const step=48000;
const legacyKey=k=>k==="lee.resume.savings-goal.v1" || k==="lee.resume.finance.v1/positions" || k==="lee.resume.spending.v1/history" || k.startsWith("lee.resume.spending.v1/group/");
async function oldRows(){
 const records={};
 for(const k of Object.keys(localStorage))if(legacyKey(k))records[k]=localStorage.getItem(k);
 const db=await new Promise((resolve,reject)=>{
   const r=indexedDB.open("lee-hyun-joo.personal.expenses",1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
   r.onupgradeneeded=()=>r.result.createObjectStore("expenses",{keyPath:"id"});
 });
 try{
   const entries=await new Promise((resolve,reject)=>{const r=db.transaction("expenses").objectStore("expenses").getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
   for(const r of entries)records["expense/"+r.id]=JSON.stringify(r);
 }finally{db.close()}
 return records;
}
function base64(bytes){
 let s="";for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s);
}
const publicHop=(nonce,part)=>location.replace(publicPage+"?transfer="+nonce+"&part="+part);
export async function enterPrivate(){
 const query=new URLSearchParams(location.search);
 if(location.origin!==privateOrigin && location.origin!==previousOrigin){
   const nonce=query.get("transfer"), index=Number(query.get("part")||"0");
   if(nonce && /^[a-f0-9-]{36}$/.test(nonce) && Number.isSafeInteger(index) && index>=0){
     let data=sessionStorage.getItem(session+"."+nonce);
     if(!data || index===0){
       data=base64(new TextEncoder().encode(JSON.stringify(await oldRows())));
       if(data.length>step)sessionStorage.setItem(session+"."+nonce,data);
     }
     const length=Math.ceil(data.length/step), part=data.slice(index*step,(index+1)*step);
     if(index+1>=length)sessionStorage.removeItem(session+"."+nonce);
     // Requests begun on the previous site predate destination markers.
     const destination=sessionStorage.getItem(targetKey)===privateOrigin?privateOrigin:previousOrigin;
     if(index+1>=length)sessionStorage.removeItem(targetKey);
     location.replace(destination+"/?receive="+nonce+"&part="+index+"&count="+length+"#"+part);
   }else{
     const destination=query.get("previous")==="1"?previousOrigin:privateOrigin;
     let hasData=false;
     try {
       hasData=Object.keys(await oldRows()).length>0;
       if(hasData)sessionStorage.setItem(targetKey,destination);
     } catch {
       // Browsers with local storage disabled can still open the hosted board.
       hasData=false;
     }
     location.replace(destination+"/"+(hasData?"?legacy=check":""));
   }
   return false;
 }
 if(query.has("receive")){
   const token=query.get("receive"), current=JSON.parse(sessionStorage.getItem(session)||"null");
   const index=Number(query.get("part")), count=Number(query.get("count")), chunk=location.hash.slice(1);
   if(!current || token!==current.nonce || index!==current.index || !Number.isInteger(count) || count<=index || !/^[A-Za-z0-9+/=]+$/.test(chunk))throw Error("transfer");
   const data=(sessionStorage.getItem(pending)||"")+chunk;
   sessionStorage.setItem(pending,data);history.replaceState(null,"","/");
   if(index+1<count){
     sessionStorage.setItem(session,JSON.stringify({nonce:token,index:index+1}));publicHop(token,index+1);return false;
   }
   sessionStorage.removeItem(session);
 }else if(query.get("legacy")==="check"){
   history.replaceState(null,"","/");
   if(sessionStorage.getItem(session)){sessionStorage.removeItem(session);sessionStorage.removeItem(pending);}
   if(!localStorage.getItem(done) && !sessionStorage.getItem(pending)){
     const nonce=crypto.randomUUID();sessionStorage.setItem(session,JSON.stringify({nonce,index:0}));publicHop(nonce,0);return false;
   }
 }
 return true;
}
export async function migratePrivate(save,validate){
 const data=sessionStorage.getItem(pending);
 if(!data || sessionStorage.getItem(session))return;
 const records=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(data),v=>v.charCodeAt(0))));
 const changes=[];
 for(const [key,value] of Object.entries(records)){
   if(!legacyKey(key) && !key.startsWith("expense/"))continue;
   changes.push({key,value:await validate(key,value),mode:"initial"});
 }
 for(let i=0;i<changes.length;i+=8)await save(changes.slice(i,i+8));
 sessionStorage.removeItem(pending);localStorage.setItem(done,"1");
}
