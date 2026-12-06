// Refreshes event-data.json from Biletinial for the rolling 60-day Kadıköy
// window: the preferred theatre venue tabs, the independent cinemas and
// mixed-programme venues (Paribu Art).
//
// The daily Hermes job used to do this sweep by hand, page by page, and gave
// up before finishing; this does the same sweep the same way every run.
// Calendar ownership, Biletix-only events and IMDb enrichment stay with the
// agent: records the scraper does not cover are carried over from the previous
// payload, and enrichment fields are copied onto matching new records.
//
//   node scripts/scrape.mjs            dry run, prints the summary
//   node scripts/scrape.mjs --write    also writes event-data.json
//   --start YYYY-MM-DD                          override the window start
import fs from "node:fs";
import path from "node:path";
import { enrichFilms } from "./tmdb.mjs";
import { enrichPlays } from "./tiyatrolar.mjs";

const BASE = "https://biletinial.com";
const UA =
  "Mozilla/5.0 (X11; Linux aarch64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140 Safari/537.36";
const DATA_FILE = path.join(process.cwd(), "event-data.json");
const WINDOW_DAYS = 60;

// `match` is the venue-name prefix a session row must carry; a production
// page lists its whole tour, and only the preferred venue's stops belong here.
const THEATRE_VENUES = [
  { name: "Moda Sahnesi", loc: 15880, match: "moda sahnesi" },
  { name: "Bostancı Gösteri Merkezi", loc: 17011, match: "bostancı gösteri merkezi" },
  { name: "Tiyatro Akla Kara", loc: 15863, match: "tiyatro akla kara" },
  { name: "Caddebostan Kültür Merkezi", loc: 15738, match: "caddebostan kültür merkezi" },
  { name: "Özgürlük Parkı", loc: 15866, match: "özgürlük parkı" },
  { name: "Kadıköy Eğitim Sahnesi", loc: 18051, match: "kadıköy eğitim sahnesi" },
  { name: "Kozzy Kozyatağı Kültür Merkezi", loc: 15767, match: "kozzy" },
  { name: "Kadıköy Barış Manço Kültür Merkezi", loc: 15834, match: "kadıköy barış manço" },
  { name: "Alan Kadıköy", loc: 16823, match: "alan kadıköy" },
  { name: "Corner Kadıköy", loc: 35155, match: "corner kadıköy" },
  { name: "Süreyya Operası", loc: 11406, match: "kadıköy belediyesi süreyya operası" },
  { name: "Altı Üstü Kabare", loc: 11390, match: "altı üstü kabare" },
  { name: "Kadıköy Entropi Sahne", loc: 21568, match: "kadıköy entropi sahne" },
  { name: "Ka Sahne Kadıköy", loc: 29286, match: "ka sahne kadıköy" },
  { name: "Babil Sahne", loc: 26614, match: "babil sahne" },
  { name: "Fil Sahne", loc: 40721, match: "fil sahne" },
  // Rows say "DasDas Sahne" or "DasDas Ataşehir" by show, and the İstinyePark
  // branch is also DasDas, so this one matches on the venue link instead.
  { name: "DasDas Ataşehir", loc: 27434, match: "dasdas", href: "/mekan/dasdas-atasehir" },
  // European side, so a different city on Biletinial. Plays only: its theatre
  // tab also carries stand-up, and its concerts aren't wanted here.
  { name: "Zorlu PSM", loc: 5736, match: "zorlu psm", city: { id: "5", url: "istanbul-avrupa" }, playsOnly: true },
];

const CINEMAS = [
  { name: "Kadıköy Sineması", path: "/tr-tr/mekan/kadikoy-sinemasi", area: "Kadıköy" },
  { name: "Caddebostan CKM Sineması", path: "/tr-tr/mekan/caddebostan-ckm-sinemasi", area: "Kadıköy" },
  {
    name: "İstanbul Yelken Kulübü Açık Hava Sineması",
    path: "/tr-tr/mekan/istanbul-yelken-kulubu-acik-hava-sinemasi",
    area: "Fenerbahçe/Kadıköy",
  },
];

// Mixed-programme venues swept from their /mekan page: every linked
// production (theatre, music, events) whose sessions are at this venue. Stage
// names vary per show ("Paribu Art Ana Sahne", "Paribu ART Ana Sahne - A
// Planı"), and sub-venue hrefs extend the path, so both match on prefix.
const MIXED_VENUES = [
  { name: "Paribu Art", path: "/tr-tr/mekan/paribu-art", match: "paribu art", area: "Hasanpaşa/Kadıköy" },
];
const MIXED_KINDS = { tiyatro: "theatre", muzik: "concert", etkinlik: "event" };

const AREAS = { "bostancı gösteri merkezi": "Bostancı/Kadıköy", kozzy: "Kozyatağı/Kadıköy", dasdas: "Ataşehir", "zorlu psm": "Zincirlikuyu/Beşiktaş" };

// Sinan has turned these down; payload preferences can add more.
const REJECTED = [
  "erol evgin", "karanlıkta diyalog", "candan erçetin", "ajda pekkan", "leman sam", "bengü", "serdar ortaç",
];

// Fields the agent adds after the sweep (IMDb, descriptions, credits). They
// are copied onto the new record for the same production or film.
const ENRICHMENT = [
  "sourceTitle", "description", "duration", "genre", "director", "cast", "rating",
  "reviewCount", "trailer", "imdbId", "imdbUrl", "imdbRating", "imdbVotes", "imdbImage",
  "imdbTitle", "imdbYear", "imdbType", "ageLimit",
];

// Comedy nights rarely say "stand-up" in the title ("Kadıköy Komedi Gecesi",
// "Açık Mikrofon"); the page genre usually does.
const isStandUp = (text) => /stand[ -]?up|komedi gecesi|açık mikrofon|open mic|comedy/i.test(text);

const MONTHS = ["ocak", "şubat", "mart", "nisan", "mayıs", "haziran", "temmuz", "ağustos", "eylül", "ekim", "kasım", "aralık"];

const args = process.argv.slice(2);
const write = args.includes("--write");
const startArg = args.includes("--start") ? args[args.indexOf("--start") + 1] : null;

const today = startArg || new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date());
const addDays = (iso, n) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const start = today;
const end = addDays(today, WINDOW_DAYS - 1);
const inWindow = (day) => day >= start && day <= end;

const errors = [];
const sources = [];
const venueReports = [];

const clean = (s) =>
  (s || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
const lower = (s) => clean(s).toLocaleLowerCase("tr-TR");

async function get(url, { ajax = false, json = false } = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url.startsWith("http") ? url : BASE + url, {
        headers: { "User-Agent": UA, ...(ajax ? { "X-Requested-With": "XMLHttpRequest" } : {}) },
        signal: AbortSignal.timeout(30000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return json ? await res.json() : await res.text();
    } catch (e) {
      if (attempt >= 3) throw new Error(`${e.message}: ${url}`);
      await new Promise((r) => setTimeout(r, 1500 * attempt));
    }
  }
}

// "10 Kasım Salı" carries no year: take the one that lands nearest the window.
function turkishDay(text) {
  const m = lower(text).match(/^(\d{1,2})\s+(\S+)/);
  if (!m) return null;
  const month = MONTHS.indexOf(m[2]);
  if (month < 0) return null;
  const year = Number(start.slice(0, 4));
  const candidates = [year - 1, year, year + 1].map(
    (y) => `${y}-${String(month + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}`,
  );
  return candidates.reduce((best, c) =>
    Math.abs(Date.parse(c) - Date.parse(start)) < Math.abs(Date.parse(best) - Date.parse(start)) ? c : best,
  );
}

function jsonLd(html) {
  const out = [];
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try {
      const v = JSON.parse(m[1]);
      out.push(...(Array.isArray(v) ? v : [v]));
    } catch {
      // Malformed blocks only cost metadata, never sessions.
    }
  }
  return out;
}

function pageImage(html) {
  for (const o of jsonLd(html)) {
    const img = Array.isArray(o.image) ? o.image[0] : o.image;
    if (typeof img === "string" && img.startsWith("http")) return img;
  }
  const og = html.match(/<meta property="og:image" content="([^"]+)"/);
  return og ? og[1] : undefined;
}

// The production page's "Hakkında" card: a free-text blurb that usually ends
// in "Role: Name" credit lines (bold or plain), plus a facts list (genre,
// duration, age limit). Credits are split off the blurb so the detail page
// shows them as director/cast rather than a wall of text.
const CREDIT_ROLE =
  /^(yaz|metin|çevir|uyarla|yönet|reji|oyuncu|oynayan|dramaturg|koreogra|müzik|beste|dekor|kostüm|ışık|afiş|yapım|yapımcı|yürütücü|asistan|sahne|ses|video|tasarım|grafik|fotoğraf|tanıtım|iletişim|teknik|danışman|hareket|kukla|animasyon|genel sanat|sanat yönet)/;
const DIRECTOR_ROLE = /(^|[\s-])(yöneten|yönetmen|yönetmeni|reji|rejisör)$/;
const CAST_ROLE = /(^|[\s-])(oyuncular|oyuncu|oynayan|oynayanlar)$/;

function details(html) {
  const out = {};
  const about = html.match(/<div class="event-card-v2__about"[^>]*>([\s\S]*?)<\/div>/)?.[1];
  if (about) {
    const rows = about
      .replace(/<br\s*\/?>[ \t]*\r?\n?/g, "\n")
      .replace(/<\/p>\s*<p[^>]*>/g, "\n\n")
      // "<strong>Role:</strong> Name" starts its own line; a bold heading is blurb.
      .replace(/<strong>([^<]*?)\s*(?::\s*<\/strong>|<\/strong>\s*:)/g, "\n$1:")
      .split("\n")
      .map(clean);
    const credit = (line) => {
      const m = line.match(/^([^:]{2,40}?)\s*:\s*(.*)$/);
      return m && CREDIT_ROLE.test(lower(m[1])) ? { role: lower(m[1]), value: m[2] } : null;
    };
    const first = rows.findIndex((l) => credit(l));
    const blurb = first < 0 ? rows : rows.slice(0, first);
    const description = blurb
      .join("\n")
      .split(/\n\s*\n/)
      .map((p) => p.split("\n").filter(Boolean).join(" "))
      .filter(Boolean)
      // Film pages end on a "buy your ticket now" line; it isn't about the film.
      .filter((p) => !/biletinizi\s+(hemen\s+)?al[ıi]n/i.test(p))
      .join("\n\n");
    if (description) out.description = description;
    // A credit's names sit on its line or the lines after, up to the next label or blank line.
    const credits = [];
    for (const line of first < 0 ? [] : rows.slice(first)) {
      const c = credit(line);
      if (c) credits.push({ role: c.role, names: c.value ? [c.value] : [] });
      else if (!line) credits.push({ role: "", names: [] });
      else if (credits.length && !/:/.test(line)) credits.at(-1).names.push(line);
    }
    for (const { role, names } of credits) {
      const list = names.flatMap((n) => n.split(/\s*,\s*/)).map((n) => n.replace(/\.$/, "")).filter(Boolean);
      if (!list.length) continue;
      if (DIRECTOR_ROLE.test(role) && !out.director) out.director = list.join(", ");
      if (CAST_ROLE.test(role)) out.cast = [...(out.cast || []), ...list];
    }
  }
  // The "Kadro" section is structured (actors with photos, crew with roles),
  // so when present it beats whatever the blurb's credit lines gave.
  const kadro = (group) => {
    const section = html.match(new RegExp(`data-cast-group="${group}"[\\s\\S]*?(?=data-cast-group=|</section>\\s*</div>)`))?.[0];
    return [...(section || "").matchAll(/<a class="cast-v2__person"[\s\S]*?<\/a>/g)].map(([a]) => ({
      name: clean(a.match(/<strong>([\s\S]*?)<\/strong>/)?.[1]),
      role: clean(a.match(/<small>([\s\S]*?)<\/small>/)?.[1]),
      image: a.match(/<img[^>]*src="([^"]+)"/)?.[1],
    })).filter((p) => p.name);
  };
  const actors = kadro("actor");
  if (actors.length) {
    out.cast = actors.map((p) => p.name);
    const photos = Object.fromEntries(actors.filter((p) => p.image).map((p) => [p.name, p.image]));
    if (Object.keys(photos).length) out.castPhotos = photos;
  }
  const directors = kadro("crew").filter((p) => DIRECTOR_ROLE.test(lower(p.role)));
  if (directors.length) out.director = directors.map((p) => p.name).join(", ");
  const fact = (label) =>
    clean(html.match(new RegExp(`<dt>${label}</dt>\\s*<dd>([\\s\\S]*?)</dd>`))?.[1]) || undefined;
  const genre = fact("Etkinlik Türü") || fact("Film Türü") || fact("Türü");
  // Film pages name the director in the hero instead of the crew list.
  if (!out.director) {
    const hero = html.match(/<p class="hero-v3__people">([\s\S]*?)<\/p>/)?.[1] || "";
    const names = [...hero.matchAll(/Yönetmen:\s*([\s\S]*?)<\/span>/g)].map((m) => clean(m[1])).filter(Boolean);
    if (names.length) out.director = names.join(", ");
  }
  const minutes = fact("Süre")?.match(/(\d+)\s*dakika/)?.[1];
  const age = fact("Yaş Sınırı");
  if (genre) out.genre = genre;
  if (minutes) out.duration = `PT${minutes}M`;
  if (age) out.ageLimit = age;
  return out;
}

// Production and event pages list every session as <div class="row …" id="seans-N" …>.
// Newer rows carry the full date in data-start; the visible text only has the
// weekday, so the "10 Kasım Salı" parse is the fallback for older markup.
function sessionRows(html) {
  const starts = [...html.matchAll(/<div class="row[^"]*" id="seans-(\d+)"/g)];
  return starts.map((m, i) => {
    const block = html.slice(m.index, starts[i + 1]?.index ?? m.index + 20000);
    const dataStart = block.match(/data-start="(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/);
    const venueLink = block.match(/<div class="vl">[\s\S]*?<a href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/);
    const price = block.match(/<div class="price">[\s\S]*?<b>([\s\S]*?)<\/b>/);
    const button = block.match(/<button[^>]*class="cta[^"]*"[^>]*>([\s\S]*?)<\/button>/);
    const buttonTag = block.match(/<button[^>]*class="(cta[^"]*)"[^>]*>/);
    const buyable =
      !!buttonTag && /seanceSelect/.test(buttonTag[1]) && !/disabled/.test(buttonTag[0]) && lower(button?.[1]).includes("bilet");
    return {
      id: m[1],
      day: dataStart?.[1] || turkishDay(clean(block.match(/<span class="d">([\s\S]*?)<\/span>/)?.[1])),
      time: clean(block.match(/<span class="tm">([\s\S]*?)<\/span>/)?.[1]) || dataStart?.[2] || "",
      venueHref: venueLink?.[1] || "",
      venue: clean(venueLink?.[2]),
      price: price ? clean(price[1]).replace(/\s*₺$/, " ₺") : undefined,
      buyable,
      label: clean(button?.[1]),
    };
  });
}

/**
 * Biletinial names a session's place "<venue> <hall>" in a dozen spellings
 * ("Caddebostan Kültür Merkezi A Salonu", "… Salon A", "… (Büyük Salon)",
 * "Paribu ART Ana Sahne - Ayakta"). We list the venue under our own name and
 * keep the hall apart, so one venue is one page.
 */
function hallOf(raw, v) {
  const name = clean(raw || "");
  const words = v.match.split(" ").length;
  const rest = lower(name).startsWith(v.match) ? name.split(/\s+/).slice(words).join(" ") : "";
  const hall = rest
    .replace(/^[\s\-–·:(]+|[\s),.;]+$/g, "")
    .replace(/^Salon ([A-Z])$/, "$1 Salonu")
    .trim();
  return hall && lower(hall) !== lower(v.name) ? hall : undefined;
}

async function theatreVenue(v) {
  const report = { venue: v.name, productions: 0, sessions: 0, soldOut: 0 };
  let rowsParsed = 0;
  venueReports.push(report);
  const city = v.city ?? { id: "77", url: "istanbul-anadolu" };
  const tab = `${BASE}/tr-tr/tiyatro/${city.url}?loc=${v.loc}`;
  sources.push({ provider: "Biletinial", kind: "venue", venue: v.name, url: tab, checkedAt: today });
  const items = [];
  for (let page = 0; page < 10; page++) {
    const q = new URLSearchParams({
      region: "tr-tr", cityId: city.id, cityUrl: city.url, order: "0", isKids: "false",
      isCampaign: "false", isForeign: "false", organizerUrl: "tiyatro", page: String(page), loc: String(v.loc),
    });
    const res = await get(`/List/GetMoreItems?${q}`, { ajax: true, json: true });
    items.push(...(res.items || []));
    if (!res.items?.length || !res.hasMore) break;
  }
  report.productions = items.length;
  const events = [];
  for (const item of items) {
    const url = `${BASE}/tr-tr/tiyatro/${item.seoUrl}`;
    try {
      const html = await get(url);
      const image = item.imageUrl ? `https://b6s54eznn8xq.merlincdn.net${item.imageUrl}` : pageImage(html);
      const info = details(html);
      for (const row of sessionRows(html)) {
        if (row.day && row.time) rowsParsed++;
        const here = v.href ? row.venueHref.includes(v.href) : lower(row.venue).startsWith(v.match);
        if (!row.day || !inWindow(row.day) || !here) continue;
        if (v.playsOnly && /stand[ -]?up|talk show|söyleşi/i.test(`${item.name} ${item.seoUrl} ${info.genre || ""}`)) continue;
        if (!row.buyable) {
          report.soldOut++;
          continue;
        }
        report.sessions++;
        events.push({
          title: clean(item.name),
          days: [row.day],
          kind: isStandUp(`${item.name} ${item.seoUrl} ${info.genre || ""}`) ? "stand-up" : "theatre",
          time: row.time,
          venue: v.name,
          ...(v.href ? {} : { hall: hallOf(row.venue, v) }),
          area: AREAS[v.match] || "Kadıköy",
          price: row.price || "price unavailable",
          url: `${url}/${row.id}`,
          availability: "available",
          source: url,
          owned: false,
          ...info,
          ...(image ? { image } : {}),
        });
      }
    } catch (e) {
      errors.push(`${v.name} · ${item.name}: ${e.message}`);
    }
  }
  // Productions listed but not one session row parsed, in or out of the
  // window, reads as a markup change rather than a quiet month.
  if (items.length && !rowsParsed) {
    errors.push(`${v.name}: ${items.length} productions listed but no sessions parsed; the page format may have changed`);
    report.broken = true;
  }
  return events;
}

async function cinemaVenue(c) {
  const report = { venue: c.name, productions: 0, sessions: 0, soldOut: 0 };
  venueReports.push(report);
  sources.push({ provider: "Biletinial", kind: "venue", venue: c.name, url: BASE + c.path, checkedAt: today });
  const html = await get(c.path);
  const links = new Map();
  for (const m of html.matchAll(/<a[^>]*href="(\/tr-tr\/(sinema|etkinlik)\/[^"?]+\?cinemaBranchId=\d+)"[^>]*>([\s\S]*?)<\/a>/g)) {
    const title = clean(m[3]);
    if (!links.has(m[1]) || (title && !links.get(m[1]).title)) links.set(m[1], { kind: m[2], title });
  }
  report.productions = links.size;
  if (!links.size && !html.includes("Seçilen kriterlere uygun etkinlik bulunamadı")) {
    errors.push(`${c.name}: no film links and no empty-programme message; the page format may have changed`);
    report.broken = true;
  }
  const sessions = [];
  const info = new Map();
  for (const [href, { kind, title: linkTitle }] of links) {
    const url = BASE + href;
    try {
      const page = await get(href);
      const title = linkTitle || clean(page.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1]);
      const image = pageImage(page);
      // Synopsis, genre, runtime, age limit, director and cast, same as stage pages.
      info.set(title, details(page));
      if (kind === "etkinlik") {
        // Event-style screenings carry their sessions inline, like theatre.
        for (const row of sessionRows(page)) {
          if (!row.day || !inWindow(row.day) || !row.venueHref.startsWith(c.path)) continue;
          if (!row.buyable) {
            report.soldOut++;
            continue;
          }
          sessions.push({ title, day: row.day, time: row.time, url, image, price: row.price, format: undefined, verified: true });
        }
        continue;
      }
      const find = (key) => page.match(new RegExp(`(?:var|let|const)\\s+${key}\\s*=\\s*["']?([\\w-]+)`))?.[1];
      const [id, lang, country] = [find("eventId"), find("langId"), find("countryCode")];
      if (!id || !lang || !country) throw new Error("missing eventId/langId/countryCode");
      const branch = new URL(url).searchParams.get("cinemaBranchId");
      const dates = await get(`/details/GetDateListForCity?eventId=${id}&langId=${lang}&cityId=77&cinemaBranchId=${branch}`);
      const days = [...new Set([...dates.matchAll(/data-date="(\d{4}-\d{2}-\d{2})"/g)].map((m) => m[1]))].filter(inWindow);
      for (const day of days) {
        const res = await get(`/dynamic/get_seances/${id}/77/${day}/${lang}/${country}?cinemaBranchId=${branch}`, { ajax: true });
        for (const cinema of res.split('class="yn_cinema"').slice(1)) {
          const venueHref = cinema.match(/class="yn_cinema_info_title"[\s\S]*?<a href="([^"]+)"/)?.[1] || "";
          if (!venueHref.replace(BASE, "").startsWith(c.path)) continue;
          for (const hall of cinema.split('class="yn_cinema_salon_info"').slice(1)) {
            const format = clean(hall.match(/<span[^>]*>([\s\S]*?)<\/span>/)?.[1]);
            for (const b of hall.matchAll(/<button([^>]*)data-title="(\d+)"([^>]*)>([\s\S]*?)<\/button>/g)) {
              const time = clean(b[4]);
              if (!/^\d{1,2}:\d{2}$/.test(time)) continue;
              if (/disabled|sold|passive|tukendi/i.test(b[1] + b[3])) {
                report.soldOut++;
                continue;
              }
              sessions.push({ title, day, time, url, image, format, verified: false });
            }
          }
        }
      }
    } catch (e) {
      errors.push(`${c.name} · ${linkTitle || href}: ${e.message}`);
    }
  }
  report.sessions = sessions.length;

  // One card per (day, title): times[] holds every session.
  const groups = new Map();
  for (const s of sessions) {
    const key = `${s.day}|${s.title}`;
    const g = groups.get(key) || { ...s, times: new Set(), formats: new Set() };
    g.times.add(s.time.padStart(5, "0"));
    if (s.format) g.formats.add(s.format);
    groups.set(key, g);
  }
  return [...groups.values()].map((g) => {
    const times = [...g.times].sort();
    return {
      days: [g.day],
      title: g.title,
      kind: "film",
      time: times.join(", "),
      ...(times.length > 1 ? { times } : {}),
      venue: c.name,
      area: c.area,
      price: g.verified && g.price ? g.price : "price unavailable",
      url: g.url,
      availability: g.verified ? "available" : "listed",
      owned: false,
      ...(g.formats.size ? { formats: [...g.formats] } : {}),
      ...(g.verified ? {} : { note: "Session times listed; ticket price and seat availability not verified." }),
      ...info.get(g.title),
      ...(g.image ? { image: g.image } : {}),
    };
  });
}

async function mixedVenue(v) {
  const report = { venue: v.name, productions: 0, sessions: 0, soldOut: 0 };
  let rowsParsed = 0;
  venueReports.push(report);
  sources.push({ provider: "Biletinial", kind: "venue", venue: v.name, url: BASE + v.path, checkedAt: today });
  const html = await get(v.path);
  const links = new Map();
  for (const m of html.matchAll(/href="\/tr-tr\/(tiyatro|muzik|etkinlik)\/([^"?\/]+)(?:\?[^"]*)?"/g))
    links.set(`/tr-tr/${m[1]}/${m[2]}`, m[1]);
  report.productions = links.size;
  const events = [];
  for (const [href, section] of links) {
    const url = BASE + href;
    try {
      const page = await get(href);
      const title = clean(page.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1]) || href.split("/").pop();
      const image = pageImage(page);
      const info = details(page);
      const kind = section === "tiyatro" && isStandUp(`${title} ${href} ${info.genre || ""}`) ? "stand-up" : MIXED_KINDS[section];
      for (const row of sessionRows(page)) {
        if (row.day && row.time) rowsParsed++;
        if (!row.day || !inWindow(row.day)) continue;
        if (!row.venueHref.startsWith(v.path) && !lower(row.venue).startsWith(v.match)) continue;
        if (!row.buyable) {
          report.soldOut++;
          continue;
        }
        report.sessions++;
        events.push({
          title,
          days: [row.day],
          kind,
          time: row.time,
          venue: v.name,
          hall: hallOf(row.venue, v),
          area: v.area,
          price: row.price || "price unavailable",
          url: `${url}/${row.id}`,
          availability: "available",
          source: url,
          owned: false,
          ...info,
          ...(image ? { image } : {}),
        });
      }
    } catch (e) {
      errors.push(`${v.name} · ${href}: ${e.message}`);
    }
  }
  // Some shows list each ticket tier as its own session (Ground Zero: 625 ₺
  // and 875 ₺ at the same 17:00); keep one card, the cheapest tier.
  const amount = (p) => Number((p || "").replace(/[^\d,]/g, "").replace(",", ".")) || Infinity;
  const best = new Map();
  for (const e of events) {
    const key = `${e.days[0]}|${e.time}|${e.title}|${lower(e.venue)}`;
    if (!best.has(key) || amount(e.price) < amount(best.get(key).price)) best.set(key, e);
  }
  report.sessions = best.size;
  if (links.size && !rowsParsed) {
    errors.push(`${v.name}: ${links.size} productions listed but no sessions parsed; the page format may have changed`);
    report.broken = true;
  }
  return [...best.values()];
}

// Records keyed by production/film, so a session's enrichment survives a new
// session id. IMDb renames swap `title`, so the original lives in sourceTitle.
const baseKey = (url) => (url || "").replace(/\/\d+(\?|$)/, "$1");
const sessionKey = (e) => `${e.days.join(",")}|${lower(e.sourceTitle || e.title)}|${lower(e.venue)}|${e.time || ""}`;

const previous = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
const scraped = [];
for (const v of THEATRE_VENUES) {
  try {
    scraped.push(...(await theatreVenue(v)));
  } catch (e) {
    errors.push(`${v.name}: ${e.message}`);
    venueReports.find((r) => r.venue === v.name).broken = true;
  }
}
for (const c of CINEMAS) {
  try {
    scraped.push(...(await cinemaVenue(c)));
  } catch (e) {
    errors.push(`${c.name}: ${e.message}`);
    (venueReports.find((r) => r.venue === c.name) || {}).broken = true;
  }
}
for (const v of MIXED_VENUES) {
  try {
    scraped.push(...(await mixedVenue(v)));
  } catch (e) {
    errors.push(`${v.name}: ${e.message}`);
    (venueReports.find((r) => r.venue === v.name) || {}).broken = true;
  }
}

const rejected = [
  ...REJECTED,
  ...(previous.preferences?.excluded_titles || []),
  ...(previous.preferences?.excluded_artists || []),
].map(lower);
for (let i = scraped.length - 1; i >= 0; i--)
  if (rejected.some((r) => lower(scraped[i].title).includes(r))) scraped.splice(i, 1);

const enrichment = new Map();
for (const e of previous.events) {
  const extra = Object.fromEntries(ENRICHMENT.filter((k) => e[k] !== undefined).map((k) => [k, e[k]]));
  if (Object.keys(extra).length) enrichment.set(baseKey(e.url), { ...extra, ...(e.sourceTitle ? { title: e.title } : {}) });
}
for (const e of scraped) {
  const extra = enrichment.get(baseKey(e.url));
  if (!extra) continue;
  if (extra.title) e.sourceTitle = e.title;
  // Fresh source details win; carried enrichment fills only what the page lacks
  // (IMDb fields, agent notes), so a changed blurb or cast does not go stale.
  for (const [k, v] of Object.entries(extra)) if (k === "title" || e[k] === undefined) e[k] = v;
}

const tmdbReport = await enrichFilms(scraped);
const playsReport = await enrichPlays(scraped);

// A venue whose sweep broke keeps its previous records rather than vanishing.
const brokenVenues = venueReports.filter((r) => r.broken).map((r) => lower(r.venue));
const scrapedVenue = (venue) => {
  const v = lower(venue);
  return [
    ...THEATRE_VENUES.map((t) => t.match),
    ...CINEMAS.map((c) => lower(c.name)),
    ...MIXED_VENUES.map((m) => m.match),
  ].find((m) => v.startsWith(m));
};
const keys = new Set(scraped.map(sessionKey));
const carried = [];
/**
 * This payload is public (repo and page bundle), so it never says who bought
 * what. Ownership lives in a private file pushed to Firestore by
 * scripts/push-tickets.mjs. A record that was only here because someone owned
 * it is dropped, note and all, rather than carried into the open.
 */
const strippedOwned = [];
for (const prev of previous.events) {
  if (prev.owned) {
    if (prev.days.some(inWindow)) strippedOwned.push(prev.title);
    continue;
  }
  const days = prev.days.filter(inWindow);
  if (!days.length) continue;
  const covered = scrapedVenue(prev.venue) && !brokenVenues.includes(scrapedVenue(prev.venue)) && /biletinial\.com/.test(prev.url || "");
  if (covered) continue;
  const rec = { ...prev, days };
  if (keys.has(sessionKey(rec))) continue;
  carried.push(rec);
}

const events = [...scraped, ...carried].map((e) => {
  const rec = { ...e };
  delete rec.owned;
  delete rec.seats;
  return rec;
}).sort(
  (a, b) => a.days[0].localeCompare(b.days[0]) || (a.time || "").localeCompare(b.time || "") || a.title.localeCompare(b.title, "tr"),
);

const prevKeys = new Set(previous.events.filter((e) => e.days.some(inWindow)).map(sessionKey));
const nextKeys = new Set(events.map(sessionKey));
const added = events.filter((e) => !prevKeys.has(sessionKey(e)));
const removed = previous.events.filter((e) => e.days.some(inWindow) && !nextKeys.has(sessionKey(e)));

const payload = {
  ...previous,
  lastUpdated: today,
  range: { start, end },
  sources: [
    ...sources,
    ...(previous.sources || []).filter((s) => !/biletinial\.com/.test(s.url || "")),
  ],
  events,
  cinemas: [],
  omitted_records: venueReports.reduce((n, r) => n + r.soldOut, 0),
  research_note:
    `Biletinial preferred venues swept by scripts/scrape.mjs on ${today}. ` +
    `Regular cinema sessions are listed times; their price and seat availability are not verified. ` +
    (carried.length ? `${carried.length} records from other sources were carried over from the previous payload without re-checking. ` : "") +
    (errors.length ? `${errors.length} source errors; affected records may be missing.` : ""),
};

if (write) fs.writeFileSync(DATA_FILE, JSON.stringify(payload, null, 2) + "\n");

const line = (e) => `  ${e.days[0]} ${e.time || ""} · ${e.sourceTitle || e.title} · ${e.venue}`;
console.log(`Window ${start} → ${end} · ${events.length} events (${scraped.length} scraped, ${carried.length} carried over)`);
for (const r of venueReports)
  console.log(`  ${r.broken ? "BROKEN " : ""}${r.venue}: ${r.productions} listed, ${r.sessions} sessions, ${r.soldOut} sold out/unavailable`);
console.log(`Added ${added.length} · Removed ${removed.length}`);
console.log(tmdbReport);
console.log(playsReport);
if (strippedOwned.length)
  console.log(`Dropped owned records (tickets go in the private file, see scripts/push-tickets.mjs):\n${strippedOwned.map((t) => `  ${t}`).join("\n")}`);
if (added.length) console.log(`New:\n${added.slice(0, 40).map(line).join("\n")}${added.length > 40 ? `\n  …and ${added.length - 40} more` : ""}`);
if (carried.length) console.log(`Carried over (not re-checked):\n${carried.map(line).join("\n")}`);
if (errors.length) console.log(`Errors (${errors.length}):\n${errors.slice(0, 20).map((e) => `  ${e}`).join("\n")}`);
console.log(write ? `Wrote ${DATA_FILE}` : "Dry run; pass --write to update event-data.json");
process.exit(brokenVenues.length ? 2 : 0);
