import fs from "node:fs";
const assets = Object.fromEntries(fs.readdirSync("assets").map(name => [name, fs.readFileSync("assets/" + name, "utf8")]));
fs.mkdirSync("dist/owner", {recursive:true});
fs.writeFileSync("dist/owner/worker.mjs", "const ASSETS = " + JSON.stringify(assets) + ";\n" + fs.readFileSync("worker.mjs", "utf8"));
