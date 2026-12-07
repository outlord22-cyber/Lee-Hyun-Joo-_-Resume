import {server as webauthn} from "@passwordless-id/webauthn";

export const origin = "https://hyunjoo-private-boards.outlord22.workers.dev";
const rpID = new URL(origin).hostname;
const registrationLifetime = 24 * 60 * 60;
const sessionLifetime = 7 * 24 * 60 * 60;
const secure = { "Cache-Control":"no-store", "Referrer-Policy":"no-referrer", "X-Content-Type-Options":"nosniff", "X-Frame-Options":"DENY" };
const result = (value,status=200,headers={})=>Response.json(value,{status,headers:{...secure,...headers}});
const now = () => Math.floor(Date.now()/1000);
const nonce = () => Array.from(crypto.getRandomValues(new Uint8Array(24)),v=>v.toString(16).padStart(2,"0")).join("");
const cookie = (name,value,seconds) => "__Host-" + name + "=" + value + "; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=" + seconds;
const readCookie = (request,name) => request.headers.get("Cookie")?.split(/;\s*/).find(part=>part.startsWith("__Host-"+name+"="))?.split("=")[1] || "";
const hash = async token => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token))),v=>v.toString(16).padStart(2,"0")).join("");
const schema = [
  "CREATE TABLE IF NOT EXISTS pk_credentials (id TEXT PRIMARY KEY, pubkey TEXT NOT NULL, counter INTEGER NOT NULL, receipt TEXT NOT NULL UNIQUE, approved INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS pk_challenges (id TEXT PRIMARY KEY, challenge TEXT NOT NULL, purpose TEXT NOT NULL, until INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS pk_sessions (digest TEXT PRIMARY KEY, credential TEXT NOT NULL, until INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS pk_challenge_expiry ON pk_challenges(until)",
  "CREATE INDEX IF NOT EXISTS pk_session_expiry ON pk_sessions(until)"
];
let ready;
async function init(db) {
  if (!ready) ready=db.batch(schema.map(s=>db.prepare(s))).catch(e=>{ready=undefined;throw e});
  await ready;
}
export async function authenticated(request,db) {
  const token=readCookie(request,"ledger");
  if (!/^[a-f0-9]{48}$/.test(token)) return false;
  await init(db);
  return Boolean(await db.prepare("SELECT 1 FROM pk_sessions s JOIN pk_credentials c ON c.id=s.credential WHERE s.digest=? AND s.until>? AND c.approved=1").bind(await hash(token),now()).first());
}
async function options(db,kind) {
  const registration=kind==="register";
  const challenge=webauthn.randomChallenge();
  const opts=registration ? {
    rp:{id:rpID,name:"내 공간"}, user:{id:webauthn.randomChallenge(),name:"내 공간",displayName:"내 공간"},
    challenge,timeout:180000,attestation:"none",pubKeyCredParams:[{type:"public-key",alg:-7},{type:"public-key",alg:-257}],
    authenticatorSelection:{residentKey:"required",userVerification:"required"}
  } : {challenge,rpId:rpID,timeout:180000,userVerification:"required"};
  const id=nonce(), clock=now();
  await db.batch([
    db.prepare("DELETE FROM pk_challenges WHERE until<=?").bind(clock),
    db.prepare("DELETE FROM pk_sessions WHERE until<=?").bind(clock),
    db.prepare("DELETE FROM pk_credentials WHERE approved=0 AND created<=?").bind(clock-registrationLifetime),
    db.prepare("INSERT INTO pk_challenges(id,challenge,purpose,until) VALUES (?,?,?,?)").bind(id,opts.challenge,kind,clock+300)
  ]);
  return result(opts,200,{"Set-Cookie":cookie("ceremony",id,300)});
}
async function finish(request,db,kind,credential) {
  if (!credential || typeof credential.id!=="string" || credential.id.length>2048) return result({error:"credential"},400);
  const id=readCookie(request,"ceremony");
  if(!/^[0-9a-f]{48}$/.test(id))return result({error:"expired"},400);
  const challenge=await db.prepare("DELETE FROM pk_challenges WHERE id=? AND purpose=? AND until>? RETURNING challenge").bind(id,kind,now()).first();
  if(!challenge)return result({error:"expired"},400);
  const checks={challenge:challenge.challenge,origin,domain:rpID,userVerified:true};
  if(kind==="register"){
    let registration;
    try{
      registration=await webauthn.verifyRegistration(credential,checks);
      if(!registration.userVerified || !["ES256","RS256"].includes(registration.credential.algorithm))return result({error:"credential"},400);
      await webauthn.parseCryptoKey(registration.credential.algorithm,registration.credential.publicKey);
    }catch{return result({error:"credential"},400)}
    const key=registration.credential;
    const receipt=crypto.randomUUID();
    await db.prepare("INSERT INTO pk_credentials(id,pubkey,counter,receipt,created) VALUES(?,?,?,?,?)")
      .bind(key.id,JSON.stringify(key),registration.authenticator.counter,receipt,now()).run();
    return result({receipt},201,{"Set-Cookie":cookie("ceremony","",0)});
  }
  const saved=await db.prepare("SELECT id,pubkey,counter,approved FROM pk_credentials WHERE id=?").bind(credential.id).first();
  if(!saved || !saved.approved)return result({error:"unapproved"},403);
  let assertion;
  try{assertion=await webauthn.verifyAuthentication(credential,JSON.parse(saved.pubkey),{...checks,counter:saved.counter});}
  catch{return result({error:"credential"},403)}
  if(!assertion.userVerified)return result({error:"credential"},403);
  const advance=await db.prepare("UPDATE pk_credentials SET counter=? WHERE id=? AND approved=1 AND counter=?")
    .bind(assertion.counter,saved.id,saved.counter).run();
  if(!advance.meta.changes)return result({error:"retry"},409);
  const token=nonce();
  await db.prepare("INSERT INTO pk_sessions(digest,credential,until) VALUES(?,?,?)").bind(await hash(token),saved.id,now()+sessionLifetime).run();
  return result({ok:true},200,{"Set-Cookie":cookie("ledger",token,sessionLifetime)});
}
export async function passkeyAPI(request,db,path,readBody) {
  if(request.method!=="POST" || request.headers.get("Origin")!==origin)return result({error:"origin"},403);
  const body=await readBody(request,96000);
  await init(db);
  if(path==="/auth/logout"){
    const token=readCookie(request,"ledger");
    if(token)await db.prepare("DELETE FROM pk_sessions WHERE digest=?").bind(await hash(token)).run();
    return result({ok:true},200,{"Set-Cookie":cookie("ledger","",0)});
  }
  if(path==="/auth/register/options" || path==="/auth/login/options")return options(db,path.split("/")[2]);
  if(path==="/auth/register/finish" || path==="/auth/login/finish")return finish(request,db,path.split("/")[2],body);
  if(path==="/auth/approve" && await authenticated(request,db)){
    if(typeof body?.receipt!=="string" || !/^[\da-f-]{36}$/i.test(body.receipt))return result({error:"receipt"},400);
    const change=await db.prepare("UPDATE pk_credentials SET approved=1 WHERE receipt=? AND approved=0 AND created>?")
      .bind(body.receipt.toLowerCase(),now()-registrationLifetime).run();
    return result({ok:Boolean(change.meta.changes)},change.meta.changes?200:404);
  }
  return result({error:"forbidden"},403);
}
