import {origin, authenticated, passkeyAPI} from "./passkey.mjs";
const publicRoot = "https://outlord22-cyber.github.io/Lee-Hyun-Joo-_-Resume/";
const publicPath = new URL(publicRoot).pathname;
const allowedKey = /^(?:lee\.resume\.(?:spending\.v1\/(?:history|group\/.{1,205})|finance\.v1\/positions|savings-goal\.v1)|(?:expense|post)\/[0-9a-f-]{36})$/u;
const sourceKeys = ["lee.resume.spending.v1/history","lee.resume.finance.v1/positions","lee.resume.savings-goal.v1"];
const privateHeaders = {
  "Cache-Control": "no-store", "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY"
};

function json(body, status = 200, headers = {}) {
  return Response.json(body, {status, headers: {...privateHeaders, ...headers}});
}
function validValue(value) {
  return value === null || (typeof value === "string" && value.length <= 3200000);
}
function validKey(key) {
  return typeof key === "string" && allowedKey.test(key);
}
function validChange(change) {
  return change && validKey(change.key) && validValue(change.value) &&
    (change.mode === "initial" || (change.mode === "compare" && validValue(change.before)));
}
function validSnapshot(snapshot) {
  return snapshot && Number.isSafeInteger(snapshot.version) && snapshot.version >= 0 &&
    snapshot.rows && typeof snapshot.rows === "object" && !Array.isArray(snapshot.rows) &&
    sourceKeys.every(key => Object.hasOwn(snapshot.rows, key)) &&
    Object.entries(snapshot.rows).every(([key, value]) => validKey(key) && validValue(value));
}
async function readBody(request, limit) {
  if (request.headers.get("Origin") !== new URL(request.url).origin) throw json({error:"origin"}, 403);
  if (request.headers.get("Content-Type")?.split(";")[0].trim() !== "application/json") throw json({error:"type"}, 415);
  if (Number(request.headers.get("Content-Length")) > limit) throw json({error:"size"}, 413);
  if (!request.body) throw json({error:"json"}, 400);
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let text = "", bytes = 0;
  for (;;) {
    const {done, value} = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > limit) {
      await reader.cancel();
      throw json({error:"size"}, 413);
    }
    text += decoder.decode(value, {stream:true});
  }
  try { return JSON.parse(text + decoder.decode()); }
  catch { throw json({error:"json"}, 400); }
}
// Store the encrypted document in bounded rows. A failed revision guard rolls back the entire batch.
const schema = "CREATE TABLE IF NOT EXISTS private_board (slot INTEGER PRIMARY KEY, rev INTEGER NOT NULL CHECK (rev > 0), body TEXT NOT NULL)";
let initialized;
async function connect(database) {
  if (!initialized) initialized = database.prepare(schema).run().catch(error => { initialized = undefined; throw error; });
  await initialized;
  return database;
}
async function readState(database) {
  const {results} = await database.prepare("SELECT slot, rev, body FROM private_board ORDER BY slot").all();
  if (!results.length) return null;
  if (results[0].slot !== -1 || results.length < 2) throw new Error("Incomplete board data");
  const text = results.slice(1).map(row => row.body).join("");
  return {revision:results[0].rev, state:JSON.parse(text)};
}
async function storeState(database, state, previousRevision) {
  const revision = previousRevision + 1;
  const guard = previousRevision === 0
    ? database.prepare("INSERT INTO private_board(slot, rev, body) VALUES(-1, 1, '')")
    : database.prepare("UPDATE private_board SET rev = CASE WHEN rev = ? THEN ? ELSE 0 END WHERE slot = -1").bind(previousRevision, revision);
  const writes = [guard, database.prepare("DELETE FROM private_board WHERE slot >= 0")];
  const text = JSON.stringify(state);
  // The size is measured in UTF-8 bytes to fit D1's per-row limit with Korean keys too.
  const bytes = new TextEncoder().encode(text);
  const decoder = new TextDecoder();
  const chunk = 1024 * 1024;
  const insert = database.prepare("INSERT INTO private_board(slot, rev, body) VALUES(?, ?, ?)");
  for (let offset = 0; offset < bytes.length; offset += chunk) {
    const end = Math.min(offset + chunk, bytes.length);
    const part = decoder.decode(bytes.subarray(offset, end), {stream:end < bytes.length});
    writes.push(insert.bind(offset / chunk, revision, part));
  }
  try {
    await database.batch(writes);
    return true;
  } catch (error) {
    const head = await database.prepare("SELECT rev FROM private_board WHERE slot = -1").first();
    if (head && head.rev !== previousRevision) return false;
    throw error;
  }
}
async function restore(request, database) {
  if (request.method !== "PUT") return json({error:"method"}, 405);
  const snapshot = await readBody(request, 32000000);
  if (!validSnapshot(snapshot)) return json({error:"snapshot"}, 400);
  const incoming = {version:snapshot.version, rows:snapshot.rows};
  for (let attempt = 0; attempt < 5; attempt++) {
    const object = await readState(database);
    if (object && !object.state.awaitingImport) return json({error:"already-imported"}, 409);
    const local = object?.state.rows || {};
    const differs = Object.entries(incoming.rows).some(([key,value]) =>
      Object.hasOwn(local,key) && local[key] !== value);
    if (differs) return json({error:"overlap"}, 409);
    const merged = {version:object ? Math.max(object.state.version,incoming.version)+1 : incoming.version,
      rows:{...incoming.rows,...local}};
    if (await storeState(database, merged, object?.revision || 0)) return json({version:merged.version}, 201);
  }
  return json({error:"busy"},503);
}
function newBoard() {
  return {version:0, rows:{}, awaitingImport:true};
}
async function records(request, database) {
  if (request.method === "GET") {
    const prior = request.headers.get("If-None-Match");
    if (prior) {
      const head = await database.prepare("SELECT rev FROM private_board WHERE slot = -1").first();
      if (head && prior === '"' + head.rev + '"') return new Response(null, {status:304, headers:{...privateHeaders, ETag:prior}});
    }
    const object = await readState(database);
    if (!object) return json(newBoard());
    const state = object.state;
    const tag = '"' + object.revision + '"';
    if (request.headers.get("If-None-Match") === tag) return new Response(null, {status:304, headers:{...privateHeaders, ETag:tag}});
    return json(state, 200, {ETag:tag});
  }
  if (request.method !== "POST") return json({error:"method"}, 405);
  const changes = await readBody(request, 12000000);
  if (!Array.isArray(changes) || !changes.length || changes.length > 500 || !changes.every(validChange)) return json({error:"format"}, 400);
  for (let attempt = 0; attempt < 5; attempt++) {
    const object = await readState(database);
    const state = object?.state || newBoard();
    let dirty = false;
    for (const item of changes) {
      const known = Object.hasOwn(state.rows, item.key);
      const previous = state.rows[item.key] ?? null;
      if (item.mode === "initial" && known) continue;
      if (known && previous === item.value) continue;
      if (item.mode === "compare" && previous !== item.before) return json({error:"conflict"}, 409);
      state.rows[item.key] = item.value;
      dirty = true;
    }
    if (!dirty) return json(state);
    state.version++;
    if (await storeState(database, state, object?.revision || 0)) return json(state);
  }
  return json({error:"busy"}, 503);
}
export default {
  async fetch(request, env, ctx) {
    try {
      const url = new URL(request.url);
      if (url.origin !== origin) {
        // Preview only the public sign-in screen. Enrollment, sessions and storage stay on the production origin.
        if (request.method==="GET" && (url.pathname==="/" || url.pathname==="/passkey.js")) {
          const script=url.pathname==="/passkey.js";
          return new Response(ASSETS[script?"passkey.js":"passkey.html"],{headers:{...privateHeaders,"Content-Type":script?"text/javascript; charset=utf-8":"text/html; charset=utf-8"}});
        }
        return json({error:"invalid-origin"},403);
      }
      if (url.pathname.startsWith("/auth/")) return await passkeyAPI(request,env.DB,url.pathname,readBody);
      if (url.pathname === "/passkey.js" && request.method === "GET") return new Response(ASSETS["passkey.js"],{headers:{...privateHeaders,"Content-Type":"text/javascript; charset=utf-8"}});
      if (!await authenticated(request,env.DB)) {
        if (request.method === "GET" && ["/","/my-space.html","/transfer.html","/approve.html", publicPath+"my-space.html"].includes(url.pathname)) {
          return new Response(ASSETS["passkey.html"],{headers:{...privateHeaders,"Content-Type":"text/html; charset=utf-8"}});
        }
        return json({error:"login"},401);
      }
      if (url.pathname === "/api/import") return await restore(request, await connect(env.DB));
      if (url.pathname === "/api/records") return await records(request, await connect(env.DB));
      if (request.method !== "GET" && request.method !== "HEAD") return json({error:"method"}, 405);
      const portfolioRoute = url.pathname.startsWith(publicPath);
      const file = portfolioRoute ? url.pathname.slice(publicPath.length) : url.pathname.slice(1) || "my-space.html";
      if (Object.hasOwn(ASSETS, file)) {
        const type = file.endsWith(".js") ? "text/javascript" : file.endsWith(".css") ? "text/css" : "text/html";
        return new Response(request.method === "HEAD" ? null : ASSETS[file], {headers:{...privateHeaders, "Content-Type":type + "; charset=utf-8"}});
      }
      if (portfolioRoute) return Response.redirect(publicRoot + file + url.search, 302);
      return json({error:"not-found"}, 404);
    } catch (error) {
      return error instanceof Response ? error : json({error:"unavailable"}, 503);
    }
  }
};
