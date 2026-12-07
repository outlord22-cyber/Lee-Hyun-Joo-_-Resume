import fs from "node:fs";
import {build} from "esbuild";
const data=Object.fromEntries(fs.readdirSync("assets").sort().map(name=>[name,fs.readFileSync("assets/"+name,"utf8")]));
await build({
  entryPoints:["worker.mjs"], outfile:"dist/owner/worker.mjs", format:"esm", platform:"browser",
  bundle:true, minify:false, legalComments:"inline", target:"es2022", charset:"utf8",
  banner:{js:"const ASSETS = "+JSON.stringify(data)+";"}
});
