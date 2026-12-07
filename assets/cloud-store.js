let rows={}, etag=null, queue=Promise.resolve(), lifetime=0;
export let awaitingImport=false;
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
export const cloudKeys=()=>Object.keys(rows).filter(k=>rows[k]!=null);
export const cloudGet=k=>rows[k]??null;
export const resetCloud=()=>{lifetime++;rows={};etag=null;awaitingImport=false;};
function schedule(fn){
 const epoch=lifetime;
 const work=queue.then(async()=>{
   if(epoch!==lifetime)throw Error("locked");
   const result=await fn();
   if(epoch!==lifetime)throw Error("locked");
   if(result){
     const changed=[...new Set([...Object.keys(rows),...Object.keys(result.rows)])].filter(k=>rows[k]!==result.rows[k]);
     awaitingImport=result.awaitingImport===true;
     rows=result.rows;etag=result.etag ?? null;
     if(changed.length)window.dispatchEvent(new CustomEvent("private-records",{detail:changed}));
   }
 });
 queue=work.catch(()=>{});return work;
}
export function refreshCloud(){
 return schedule(async()=>{
   const response=await fetch("/api/records",{cache:"no-store",headers:etag?{"If-None-Match":etag}:{}});
   if(response.status===304)return;
   if(!response.ok)throw Error("sync");
   const result=await response.json();
   result.etag=response.headers.get("ETag");
   return result;
 });
}
export function writeCloud(changes){
 return schedule(async()=>{
   const response=await fetch("/api/records",{method:"POST",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify(changes)});
   if(!response.ok)throw Error(response.status===409?"conflict":"sync");
   return response.json();
 });
}
export function putCloud(key,value,before=cloudGet(key)){
 return writeCloud([{key,value,before,mode:"compare"}]);
}
export function addMissing(key,value){
 if(own(rows,key))return Promise.resolve();
 return writeCloud([{key,value,mode:"initial"}]);
}
