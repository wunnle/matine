#!/usr/bin/env node
/**
 * Pushes your tickets to Firestore, where only you can read them once signed in
 * (users/{uid}/private/tickets; see firestore.rules and src/lib/tickets.ts).
 * Tickets never go in event-data.json: that file is public in the repo and in
 * the page bundle.
 *
 *   node scripts/push-tickets.mjs [--dry-run]
 *
 * Reads, both outside the repo:
 *   ~/.config/matine/firebase-admin.json  service account key (never commit)
 *   ~/.config/matine/tickets.json         { "uid": "<Firebase uid>", "tickets": [
 *       { "title", "venue", "day": "YYYY-MM-DD", "time"?: "HH:MM", "seats"?, "url"? } ] }
 *
 * Paths can be overridden with MATINE_ADMIN_KEY and MATINE_TICKETS. Tickets more
 * than 30 days old are left out. The doc is replaced whole each run, so the file
 * is the truth: delete a line there to remove a ticket.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = path.join(os.homedir(), ".config", "matine");
const KEY_FILE = process.env.MATINE_ADMIN_KEY || path.join(dir, "firebase-admin.json");
const TICKETS_FILE = process.env.MATINE_TICKETS || path.join(dir, "tickets.json");
const dryRun = process.argv.includes("--dry-run");

const fail = (msg) => {
  console.error(msg);
  process.exit(1);
};

const key = JSON.parse(fs.readFileSync(KEY_FILE, "utf8"));
if (key.type !== "service_account" || !key.private_key || !key.client_email || !key.project_id)
  fail(`${KEY_FILE} isn't a service account key`);
const file = JSON.parse(fs.readFileSync(TICKETS_FILE, "utf8"));
if (typeof file.uid !== "string" || !/^[A-Za-z0-9]{10,128}$/.test(file.uid)) fail(`${TICKETS_FILE}: "uid" is missing or odd`);
if (!Array.isArray(file.tickets)) fail(`${TICKETS_FILE}: "tickets" should be a list`);

const FIELDS = ["title", "venue", "day", "time", "seats", "url"];
const cutoff = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
const tickets = file.tickets
  .map((t, i) => {
    for (const f of ["title", "venue", "day"]) if (typeof t[f] !== "string" || !t[f].trim()) fail(`ticket ${i}: "${f}" is required`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(t.day)) fail(`ticket ${i}: "day" should be YYYY-MM-DD`);
    if (t.time !== undefined && !/^\d{2}:\d{2}$/.test(t.time)) fail(`ticket ${i}: "time" should be HH:MM`);
    return Object.fromEntries(FIELDS.filter((f) => typeof t[f] === "string" && t[f].trim()).map((f) => [f, t[f].trim()]));
  })
  .filter((t) => t.day >= cutoff)
  .sort((a, b) => a.day.localeCompare(b.day) || (a.time ?? "").localeCompare(b.time ?? ""));

console.log(`${tickets.length} tickets for ${file.uid.slice(0, 6)}…`);
for (const t of tickets) console.log(`  ${t.day} ${t.time ?? "     "} · ${t.title} · ${t.venue}${t.seats ? ` · ${t.seats}` : ""}`);
if (dryRun) {
  console.log("Dry run; nothing sent.");
  process.exit(0);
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

const str = (s) => ({ stringValue: s });
const doc = {
  fields: {
    updatedAt: { timestampValue: new Date().toISOString() },
    tickets: {
      arrayValue: {
        values: tickets.map((t) => ({ mapValue: { fields: Object.fromEntries(Object.entries(t).map(([k, v]) => [k, str(v)])) } })),
      },
    },
  },
};
const url = `https://firestore.googleapis.com/v1/projects/${key.project_id}/databases/(default)/documents/users/${file.uid}/private/tickets`;
const res = await fetch(url, {
  method: "PATCH",
  headers: { authorization: `Bearer ${access_token}`, "content-type": "application/json" },
  body: JSON.stringify(doc),
});
if (!res.ok) fail(`Write failed: ${res.status} ${await res.text()}`);
console.log("Pushed.");
