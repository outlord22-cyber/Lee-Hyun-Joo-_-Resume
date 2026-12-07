export const origin = "https://hyunjoo-private-boards.outlord22.workers.dev";
const clock = () => Math.floor(Date.now() / 1000);
const secret = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, "0")).join("");
const hex64 = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
async function digest(value) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
}
function equal(left, right) {
  if (left.length !== right.length) return false;
  let delta = 0;
  for (let i = 0; i < left.length; i++) delta |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return delta === 0;
}
const cookie = (name, value, age) => "__Host-" + name + "=" + value + "; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=" + age;
function readCookie(request, name) {
  const prefix = "__Host-" + name + "=";
  return request.headers.get("Cookie")?.split(/;\s*/).find(v => v.startsWith(prefix))?.slice(prefix.length) || "";
}
let ready;
function init(db) {
  return ready ||= db.batch([
    "CREATE TABLE IF NOT EXISTS board_legacy_wrap (id INTEGER PRIMARY KEY CHECK(id=1), salt TEXT NOT NULL, iv TEXT NOT NULL, wrapped TEXT NOT NULL)",
    "CREATE TABLE IF NOT EXISTS board_password (id INTEGER PRIMARY KEY CHECK(id=1), salt TEXT NOT NULL, verifier TEXT NOT NULL, box TEXT NOT NULL)",
    "CREATE TABLE IF NOT EXISTS board_password_sessions (digest TEXT PRIMARY KEY, expires INTEGER NOT NULL)",
    "CREATE TABLE IF NOT EXISTS board_password_setup (digest TEXT PRIMARY KEY, receipt TEXT NOT NULL UNIQUE, approved INTEGER NOT NULL DEFAULT 0, expires INTEGER NOT NULL)",
    "CREATE TABLE IF NOT EXISTS board_auth_limits (bucket TEXT PRIMARY KEY, hits INTEGER NOT NULL, expires INTEGER NOT NULL)"
  ].map(sql=>db.prepare(sql))).catch(error=>{ready=undefined;throw error});
}
async function allowedSetup(request, db) {
  const ticket = readCookie(request, "setup");
  if (hex64(ticket) && await db.prepare("SELECT 1 FROM board_password_setup WHERE digest=? AND approved=1 AND expires>?").bind(await digest(ticket), clock()).first()) return true;
  // A previously verified owner can perform the one-time transition on their own device.
  const prior = readCookie(request, "ledger");
  if (!/^[a-f0-9]{48}$/.test(prior)) return false;
  const legacy = await db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pk_sessions'").first();
  return Boolean(legacy && await db.prepare("SELECT 1 FROM pk_sessions s JOIN pk_credentials c ON c.id=s.credential WHERE s.digest=? AND s.until>? AND c.approved=1").bind(await digest(prior),clock()).first());
}
export async function authenticated(request, db) {
  const token=readCookie(request,"board");
  if (!hex64(token)) return false;
  await init(db);
  return Boolean(await db.prepare("SELECT 1 FROM board_password_sessions WHERE digest=? AND expires>?").bind(await digest(token),clock()).first());
}
async function withinLimit(db, request, purpose) {
  const now=clock(), period=10*60, end=(Math.floor(now/period)+1)*period;
  const ip=await digest(request.headers.get("CF-Connecting-IP")||"unknown");
  const add=db.prepare("INSERT INTO board_auth_limits(bucket,hits,expires) VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 RETURNING hits");
  const prefix=purpose+"-"+end+"-";
  const [,specific,all]=await db.batch([
    db.prepare("DELETE FROM board_auth_limits WHERE expires<=?").bind(now),
    add.bind(prefix+ip,end),add.bind(prefix+"all",end)
  ]);
  return specific.results[0].hits<=12 && all.results[0].hits<=80;
}
async function signedIn(db, box, json) {
  const token=secret(), ttl=8*60*60;
  await db.batch([
    db.prepare("DELETE FROM board_password_sessions WHERE expires<=?").bind(clock()),
    db.prepare("INSERT INTO board_password_sessions(digest,expires) VALUES(?,?)").bind(await digest(token),clock()+ttl)
  ]);
  return json({box},200,{"Set-Cookie":cookie("board",token,ttl)});
}
export async function passwordAPI(request, db, path, readBody, json) {
  await init(db);
  if (path==="/auth/config" && request.method==="GET") {
    const saved=await db.prepare("SELECT salt FROM board_password WHERE id=1").first();
    if (saved) return json({configured:true,salt:saved.salt});
    const canSetup=await allowedSetup(request,db);
    const legacy=canSetup?await db.prepare("SELECT salt,iv,wrapped FROM board_legacy_wrap WHERE id=1").first():null;
    return json({configured:false,canSetup,legacy});
  }
  if (request.method!=="POST") return json({error:"method"},405);
  const body=await readBody(request,2048);
  if (path==="/auth/logout") {
    const token=readCookie(request,"board");
    if (hex64(token)) await db.prepare("DELETE FROM board_password_sessions WHERE digest=?").bind(await digest(token)).run();
    return json({ok:true},200,{"Set-Cookie":cookie("board","",0)});
  }
  if (path==="/auth/setup-request") {
    if (await db.prepare("SELECT 1 FROM board_password WHERE id=1").first()) return json({error:"configured"},409);
    const existing=readCookie(request,"setup");
    if(hex64(existing)){
      const row=await db.prepare("SELECT receipt FROM board_password_setup WHERE digest=? AND expires>?").bind(await digest(existing),clock()).first();
      if(row)return json(row);
    }
    if(!await withinLimit(db,request,"setup"))return json({error:"throttled"},429);
    const ticket=secret(), receipt=crypto.randomUUID(), ttl=3600;
    await db.batch([db.prepare("DELETE FROM board_password_setup WHERE expires<=?").bind(clock()),
      db.prepare("INSERT INTO board_password_setup(digest,receipt,expires) VALUES(?,?,?)").bind(await digest(ticket),receipt,clock()+ttl)]);
    return json({receipt},201,{"Set-Cookie":cookie("setup",ticket,ttl)});
  }
  if (path==="/auth/setup") {
    if(!await allowedSetup(request,db))return json({error:"owner"},403);
    if (!hex64(body?.proof) || !/^[A-Za-z0-9+/]{22}==$/.test(body?.salt||"") ||
        !Array.isArray(body?.box) || body.box.length!==2 ||
        !/^[A-Za-z0-9+/]{16}$/.test(body.box[0]) || !/^[A-Za-z0-9+/]{64}$/.test(body.box[1])) return json({error:"format"},400);
    const box=JSON.stringify(body.box);
    const change=await db.prepare("INSERT INTO board_password(id,salt,verifier,box) VALUES(1,?,?,?) ON CONFLICT(id) DO NOTHING")
      .bind(body.salt,await digest(body.proof),box).run();
    if(!change.meta.changes)return json({error:"configured"},409);
    return signedIn(db,body.box,json);
  }
  if (path==="/auth/session") {
    if(!hex64(body?.proof))return json({error:"format"},400);
    if(!await withinLimit(db,request,"login"))return json({error:"throttled"},429,{"Retry-After":"600"});
    const saved=await db.prepare("SELECT verifier,box FROM board_password WHERE id=1").first();
    if(!saved || !equal(await digest(body.proof),saved.verifier))return json({error:"credentials"},401);
    return signedIn(db,JSON.parse(saved.box),json);
  }
  return json({error:"not-found"},404);
}
