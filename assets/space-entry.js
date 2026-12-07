const publicPage="https://outlord22-cyber.github.io/Lee-Hyun-Joo-_-Resume/my-space.html";
export const privateOrigin = location.origin;
const pending="space.transfer.pending", session="space.transfer.session", done="space.transfer.done";
const legacyKey=k=>k==="lee.resume.savings-goal.v1" || k==="lee.resume.finance.v1/positions" || k==="lee.resume.spending.v1/history" || k.startsWith("lee.resume.spending.v1/group/");
const publicHop=(nonce,part)=>location.replace(publicPage+"?transfer="+nonce+"&part="+part);
export async function enterPrivate(){
 const query=new URLSearchParams(location.search);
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
