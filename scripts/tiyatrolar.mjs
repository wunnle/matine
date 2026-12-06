// Audience scores from tiyatrolar.com.tr for the plays the scraper found:
// "1481 kullanıcı alkışı ile 10 üzerinden 8.6 alkış".
//
// A title search there returns every production ever staged under that name
// ("Kayıp El": DasDas 2017, Erzurum DT 2019, …), so a candidate only counts
// when its page names someone from Biletinial's director or cast line. With
// no names to check, a lone candidate from the last three years is accepted.
// Lookups are cached in ~/.cache/matine and re-checked weekly.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const BASE = "https://tiyatrolar.com.tr";
const CACHE_FILE = path.join(os.homedir(), ".cache", "matine", "tiyatrolar.json");
const FRESH_MS = 7 * 24 * 60 * 60 * 1000;
const UA = "Mozilla/5.0 (X11; Linux aarch64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140 Safari/537.36";
const KINDS = new Set(["theatre", "stand-up", "musical", "kids"]);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url) {
  await sleep(250); // one request at a time, gently
  const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`tiyatrolar answered ${res.status}`);
  return res.text();
}

const norm = (s) =>
  (s || "")
    .replace(/İ/g, "i")
    .toLocaleLowerCase("tr-TR")
    .replace(/ı/g, "i")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const text = (html) =>
  norm(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " "));

/** Search hits for plays: slug, title, "company / year". */
function searchHits(html) {
  const hits = [];
  const re = /<a title="([^"]*)" href="https:\/\/tiyatrolar\.com\.tr\/tiyatro\/([^"]+)">[\s\S]*?<span>([^<]*)<\/span>/g;
  for (const m of html.matchAll(re)) {
    const year = Number(/(\d{4})\s*$/.exec(m[3])?.[1]) || 0;
    hits.push({ title: m[1], slug: m[2], company: m[3].replace(/\s*\/\s*\d{4}\s*$/, "").trim(), year });
  }
  return hits;
}

function score(html) {
  const avg = /counter_avg_of_vote">\s*([\d.,]+)/.exec(html)?.[1];
  const votes = /counter_num_of_voter">\s*(\d+)/.exec(html)?.[1];
  return avg && votes ? { rating: Number(avg.replace(",", ".")), votes: Number(votes) } : null;
}

/** Director and cast surnames-and-names to look for on a candidate page. */
function people(e) {
  const names = [...(e.director ? e.director.split(/,|&| ve /) : []), ...(e.cast ?? [])]
    .map(norm)
    .filter((n) => n.split(" ").length >= 2);
  return [...new Set(names)];
}

async function lookup(e) {
  const title = norm(e.title);
  const hits = searchHits(await get(`${BASE}/arama-sonucu?s=${encodeURIComponent(e.title)}`))
    .filter((h) => norm(h.title) === title)
    .sort((a, b) => b.year - a.year);
  if (!hits.length) return null;
  const names = people(e);
  const thisYear = new Date().getFullYear();
  for (const h of hits.slice(0, 4)) {
    const html = await get(`${BASE}/tiyatro/${h.slug}`);
    const page = text(html);
    const named = names.length ? names.some((n) => page.includes(n)) : hits.length === 1 && h.year >= thisYear - 3;
    if (!named) continue;
    const s = score(html);
    return { url: `${BASE}/tiyatro/${h.slug}`, ...(s ?? {}) };
  }
  return null;
}

export async function enrichPlays(events) {
  let cache = {};
  try {
    cache = JSON.parse(fs.readFileSync(CACHE_FILE, "utf8"));
  } catch {}

  const plays = events.filter((e) => KINDS.has(e.kind));
  const byTitle = new Map();
  for (const e of plays) if (!byTitle.has(norm(e.title))) byTitle.set(norm(e.title), e);

  let fetched = 0;
  let failed = 0;
  for (const [key, e] of byTitle) {
    const cached = cache[key];
    if (cached && Date.now() - cached.at < FRESH_MS) continue;
    try {
      cache[key] = { at: Date.now(), data: await lookup(e) };
      fetched++;
    } catch {
      failed++; // keep any stale entry; the site being down shouldn't strip scores
    }
  }

  fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true });
  fs.writeFileSync(`${CACHE_FILE}.tmp`, JSON.stringify(cache));
  fs.renameSync(`${CACHE_FILE}.tmp`, CACHE_FILE);

  let rated = 0;
  for (const e of plays) {
    const t = cache[norm(e.title)]?.data;
    if (!t) continue;
    e.tiyatrolarUrl = t.url;
    // A handful of votes says little; show the score from ten up.
    if (t.rating && t.votes >= 10) {
      e.tiyatrolarRating = t.rating;
      e.tiyatrolarVotes = t.votes;
      rated++;
    }
  }
  const matched = [...byTitle.keys()].filter((k) => cache[k]?.data).length;
  return `tiyatrolar: ${matched}/${byTitle.size} plays matched, ${rated} listings scored, ${fetched} looked up${failed ? `, ${failed} failed` : ""}`;
}
