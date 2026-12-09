// Publishes a firestore.rules file as the live Firestore rules for the Matine project.
// Usage: node rules-publish.mjs <path/to/firestore.rules>
import fs from "node:fs"; import crypto from "node:crypto"; import os from "node:os"; import path from "node:path";
const src = fs.readFileSync(process.argv[2], "utf8");
const key = JSON.parse(fs.readFileSync(path.join(os.homedir(), ".config/matine/firebase-admin.json"), "utf8"));
const b64 = (v) => Buffer.from(typeof v === "string" ? v : JSON.stringify(v)).toString("base64url");
const now = Math.floor(Date.now() / 1000);
const u = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({ iss: key.client_email, scope: "https://www.googleapis.com/auth/cloud-platform", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 600 })}`;
const jwt = `${u}.${crypto.sign("RSA-SHA256", Buffer.from(u), key.private_key).toString("base64url")}`;
const tok = await (await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }) })).json();
const h = { authorization: `Bearer ${tok.access_token}`, "content-type": "application/json" };
const p = `projects/${key.project_id}`;
const rsRes = await fetch(`https://firebaserules.googleapis.com/v1/${p}/rulesets`, { method: "POST", headers: h, body: JSON.stringify({ source: { files: [{ name: "firestore.rules", content: src }] } }) });
const rs = await rsRes.json();
if (!rs.name) { console.log("ruleset rejected:", JSON.stringify(rs).slice(0, 600)); process.exit(1); }
const relRes = await fetch(`https://firebaserules.googleapis.com/v1/${p}/releases/cloud.firestore`, { method: "PATCH", headers: h, body: JSON.stringify({ release: { name: `${p}/releases/cloud.firestore`, rulesetName: rs.name } }) });
const rel = await relRes.json();
console.log(rel.rulesetName === rs.name ? `released ${rs.name.split("/").pop()} at ${rel.updateTime}` : `release failed: ${JSON.stringify(rel).slice(0, 400)}`);
