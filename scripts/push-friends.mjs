#!/usr/bin/env node
/**
 * Copies friends' likes into your private doc (users/{uid}/private/friends), so the site can show
 * them to you alone: a rabbit on the tile, and counted under "Yours" (src/lib/friends.ts). Their
 * marks stay readable only by them (firestore.rules); this runs with the admin key, which rules
 * don't apply to, and nothing about it reaches the repo or the page bundle.
 *
 *   node scripts/push-friends.mjs [--dry-run]
 *
 * Reads, both outside the repo:
 *   ~/.config/matine/firebase-admin.json  service account key (never commit)
 *   ~/.config/matine/friends.json         { "viewers": [ { "uid": "<viewer uid>", "friends": [ { "uid", "name" } ] } ] }
 *                                         (each viewer sees the listed friends' likes; the old single
 *                                         { "uid", "friends" } shape still works)
 *
 * Paths can be overridden with MATINE_ADMIN_KEY and MATINE_FRIENDS. The doc is replaced whole, and
 * only when the likes changed, so it can run every few minutes. Prints one line.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = path.join(os.homedir(), ".config", "matine");
const KEY_FILE = process.env.MATINE_ADMIN_KEY || path.join(dir, "firebase-admin.json");
const FRIENDS_FILE = process.env.MATINE_FRIENDS || path.join(dir, "friends.json");
const dryRun = process.argv.includes("--dry-run");

const fail = (msg) => {
  console.error(msg);
  process.exit(1);
};
const UID = /^[A-Za-z0-9]{10,128}$/;

const key = JSON.parse(fs.readFileSync(KEY_FILE, "utf8"));
if (key.type !== "service_account" || !key.private_key || !key.client_email || !key.project_id)
  fail(`${KEY_FILE} isn't a service account key`);
const file = JSON.parse(fs.readFileSync(FRIENDS_FILE, "utf8"));
// { viewers: [ { uid, friends } ] } shares in several directions; a lone { uid, friends } still works.
const viewers = Array.isArray(file.viewers) ? file.viewers : [file];
for (const [v, viewer] of viewers.entries()) {
  if (typeof viewer.uid !== "string" || !UID.test(viewer.uid)) fail(`viewer ${v}: "uid" is missing or odd`);
  if (!Array.isArray(viewer.friends)) fail(`viewer ${v}: "friends" should be a list`);
  for (const [i, f] of viewer.friends.entries())
    if (typeof f.uid !== "string" || !UID.test(f.uid) || typeof f.name !== "string" || !f.name.trim())
      fail(`viewer ${v}, friend ${i}: needs "uid" and "name"`);
}

// A short-lived OAuth token from the service account: a signed JWT traded at Google's token endpoint.
const b64 = (v) => Buffer.from(typeof v === "string" ? v : JSON.stringify(v)).toString("base64url");
const now = Math.floor(Date.now() / 1000);
const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({
  iss: key.client_email,
  scope: "https://www.googleapis.com/auth/datastore",
  aud: "https://oauth2.googleapis.com/token",
  iat: now,
  exp: now + 600,
})}`;
const jwt = `${unsigned}.${crypto.sign("RSA-SHA256", Buffer.from(unsigned), key.private_key).toString("base64url")}`;
const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }),
});
if (!tokenRes.ok) fail(`Token request failed: ${tokenRes.status} ${await tokenRes.text()}`);
const { access_token } = await tokenRes.json();
const headers = { authorization: `Bearer ${access_token}`, "content-type": "application/json" };
const base = `https://firestore.googleapis.com/v1/projects/${key.project_id}/databases/(default)/documents`;

/** A friend's liked show slugs, from their marks (ids are encodeURIComponent("like:<slug>")). */
async function likesOf(uid) {
  const slugs = [];
  let page = "";
  do {
    const res = await fetch(`${base}/users/${uid}/marks?pageSize=300${page ? `&pageToken=${page}` : ""}`, { headers });
    if (!res.ok) fail(`Reading ${uid.slice(0, 6)}…'s marks failed: ${res.status} ${await res.text()}`);
    const json = await res.json();
    for (const d of json.documents ?? []) {
      const id = decodeURIComponent(d.name.split("/").pop());
      if (id.startsWith("like:") && d.fields?.mark?.stringValue === "like") slugs.push(id.slice(5));
    }
    page = json.nextPageToken ?? "";
  } while (page);
  return slugs.sort();
}

const likesCache = new Map();
const lines = [];
for (const viewer of viewers) {
  const friends = [];
  for (const f of viewer.friends) {
    if (!likesCache.has(f.uid)) likesCache.set(f.uid, await likesOf(f.uid));
    friends.push({ name: f.name.trim(), likes: likesCache.get(f.uid) });
  }
  const summary = `${viewer.uid.slice(0, 6)}… sees ${friends.map((f) => `${f.name} ${f.likes.length}`).join(", ")}`;

  const url = `${base}/users/${viewer.uid}/private/friends`;
  const current = await fetch(url, { headers });
  const was = current.ok ? JSON.stringify(fromFields((await current.json()).fields)) : "";
  if (was === JSON.stringify(friends)) {
    lines.push(`unchanged: ${summary}`);
    continue;
  }
  if (dryRun) {
    lines.push(`would push: ${summary}`);
    continue;
  }

  const str = (s) => ({ stringValue: s });
  const doc = {
    fields: {
      updatedAt: { timestampValue: new Date().toISOString() },
      friends: {
        arrayValue: {
          values: friends.map((f) => ({
            mapValue: { fields: { name: str(f.name), likes: { arrayValue: { values: f.likes.map(str) } } } },
          })),
        },
      },
    },
  };
  const res = await fetch(url, { method: "PATCH", headers, body: JSON.stringify(doc) });
  if (!res.ok) fail(`Write failed for ${viewer.uid.slice(0, 6)}…: ${res.status} ${await res.text()}`);
  lines.push(`pushed: ${summary}`);
}
console.log(lines.join(" · "));

/** The stored doc back as [{ name, likes }], to compare with what we'd write. */
function fromFields(fields) {
  return (fields?.friends?.arrayValue?.values ?? []).map((v) => ({
    name: v.mapValue.fields.name.stringValue,
    likes: (v.mapValue.fields.likes?.arrayValue?.values ?? []).map((s) => s.stringValue),
  }));
}
