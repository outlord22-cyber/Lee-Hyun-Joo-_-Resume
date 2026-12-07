let rows={}, version=-1, queue=Promise.resolve(), lifetime=0;
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
export const cloudKeys=()=>Object.keys(rows).filter(k=>rows[k]!=null);
export const cloudGet=k=>rows[k]??null;
export const resetCloud=()=>{lifetime++;rows={};version=-1;};
function schedule(fn){
 const epoch=lifetime;
 const work=queue.then(async()=>{
   if(epoch!==lifetime)throw Error("locked");
   const result=await fn();
   if(epoch!==lifetime)throw Error("locked");
   if(result){
     const changed=[...new Set([...Object.keys(rows),...Object.keys(result.rows)])].filter(k=>rows[k]!==result.rows[k]);
     rows=result.rows;version=result.version;
     if(changed.length)window.dispatchEvent(new CustomEvent("private-records",{detail:changed}));
   }
 });
 queue=work.catch(()=>{});return work;
}
export function refreshCloud(){
 return schedule(async()=>{
   const response=await fetch("/api/records",{cache:"no-store",headers:version<0?{}:{"If-None-Match":'"'+version+'"'}});
   if(response.status===304)return;
   if(!response.ok)throw Error("sync");
   return response.json();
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
