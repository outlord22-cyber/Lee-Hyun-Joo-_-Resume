const encode = new TextEncoder();
const decode = new TextDecoder();
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
function b64(data) {
  const view=new Uint8Array(data), chunks=[];
  for (let i=0;i<view.length;i+=8192) chunks.push(String.fromCharCode(...view.subarray(i,i+8192)));
  return btoa(chunks.join(""));
}
async function savePrivate(key, name, value, signal, {onlyIfMissing = false} = {}) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:encode.encode(name)},key,encode.encode(value));
  if (!signal.aborted && (!onlyIfMissing || localStorage.getItem(name) === null)) {
    localStorage.setItem(name, JSON.stringify([b64(iv),b64(data)]));
  }
}
async function readPrivate(key, name) {
  const raw = localStorage.getItem(name);
  if (!raw) return null;
  const [iv,cipher] = JSON.parse(raw);
  return decode.decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:bytes(iv),additionalData:encode.encode(name)},key,bytes(cipher)));
}
function validDate(s) {
  if (typeof s!=="string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const date=new Date(s+"T00:00:00Z");
  return Number.isFinite(+date) && date.toISOString().slice(0,10)===s;
}

export { readPrivate, savePrivate, validDate };
