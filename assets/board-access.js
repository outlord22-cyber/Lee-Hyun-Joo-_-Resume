const utf8=new TextEncoder();
const un64=value=>Uint8Array.from(atob(value), c=>c.charCodeAt(0));
const b64=value=>btoa(String.fromCharCode(...new Uint8Array(value)));
export async function endpoint(path,body) {
  const options=body===undefined?{}:{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)};
  const response=await fetch("/auth/"+path,{...options,cache:"no-store"});
  const data=await response.json();
  if(!response.ok)throw Error(data.error||"network");
  return data;
}
async function derive(password,salt) {
  const material=await crypto.subtle.importKey("raw",utf8.encode(password),"PBKDF2",false,["deriveBits"]);
  const root=await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:un64(salt),iterations:600000},material,256);
  const master=await crypto.subtle.importKey("raw",root,"HKDF",false,["deriveBits","deriveKey"]);
  const info=label=>({name:"HKDF",hash:"SHA-256",salt:un64(salt),info:utf8.encode("board-v1/"+label)});
  const proofBytes=await crypto.subtle.deriveBits(info("login"),master,256);
  const proof=Array.from(new Uint8Array(proofBytes),v=>v.toString(16).padStart(2,"0")).join("");
  const wrap=await crypto.subtle.deriveKey(info("encryption"),master,{name:"AES-GCM",length:256},false,["wrapKey","unwrapKey"]);
  return {proof,wrap};
}
async function dataKey(wrap,box) {
  return crypto.subtle.unwrapKey("raw",un64(box[1]),wrap,{name:"AES-GCM",iv:un64(box[0])},{name:"AES-GCM"},false,["encrypt","decrypt"]);
}
export async function enter(password,salt) {
  const {proof,wrap}=await derive(password,salt);
  const result=await endpoint("session",{proof});
  return dataKey(wrap,result.box);
}
export async function configure(password,legacyKey) {
  const salt=b64(crypto.getRandomValues(new Uint8Array(16)));
  const {proof,wrap}=await derive(password,salt), iv=crypto.getRandomValues(new Uint8Array(12));
  const encrypted=await crypto.subtle.wrapKey("raw",legacyKey,wrap,{name:"AES-GCM",iv});
  const box=[b64(iv),b64(encrypted)];
  const key=await dataKey(wrap,box);
  await endpoint("setup",{salt,proof,box});
  return key;
}
