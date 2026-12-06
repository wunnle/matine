// TMDB details for the films the scraper found, the same lookup the watchlist
// and the TV launcher use: an English synopsis and genres (Biletinial's are
// Turkish), a backdrop, the trailer, the original title, the IMDb id and score.
//
// The key is the watchlist's (TMDB_API_KEY in the environment, or in
// ~/.config/watchlist/env); without one this step is skipped and the films
// keep what Biletinial gave them. Lookups are cached in ~/.cache/matine so the
// daily run only asks TMDB about new titles, and re-checks each one weekly.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const API = "https://api.themoviedb.org/3";
const IMG = "https://image.tmdb.org/t/p/";
const CINEMETA = "https://v3-cinemeta.strem.io";
const CACHE_FILE = path.join(os.homedir(), ".cache", "matine", "tmdb.json");
const FRESH_MS = 7 * 24 * 60 * 60 * 1000;

function token() {
  if (process.env.TMDB_API_KEY) return process.env.TMDB_API_KEY.trim();
  try {
    const env = fs.readFileSync(path.join(os.homedir(), ".config", "watchlist", "env"), "utf8");
    return /^TMDB_API_KEY=(.*)$/m.exec(env)?.[1]?.trim() || null;
  } catch {
    return null;
  }
}

async function getJson(url, headers = {}) {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
  return res.json();
}

const norm = (s) =>
  (s || "")
    .toLocaleLowerCase("tr-TR")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** "PT105M" or "PT1H45M" → minutes; Biletinial's runtime, for checking a match. */
const minutes = (d) => {
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?/.exec(d || "");
  return m && (m[1] || m[2]) ? Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0) : null;
};

/**
 * The search result for a Biletinial title: an exact title match (Turkish or
 * original) first, most popular among those, else the top result. A runtime
 * more than 15 minutes off Biletinial's means it found a different film.
 */
function pick(title, results) {
  const q = norm(title);
  const exact = results
    .filter((r) => norm(r.title) === q || norm(r.original_title) === q)
    .sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0));
  return exact[0] ?? results[0] ?? null;
}

function trailerUrl(videos = []) {
  const yt = videos.filter((v) => v.site === "YouTube" && v.type === "Trailer");
  const key = (yt.find((v) => v.official) ?? yt[0])?.key;
  return key ? `https://www.youtube.com/watch?v=${key}` : undefined;
}

async function imdbScore(imdbId) {
  try {
    const { meta } = await getJson(`${CINEMETA}/meta/movie/${imdbId}.json`);
    const score = Number.parseFloat(meta?.imdbRating);
    return Number.isFinite(score) && score > 0 ? score.toFixed(1) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Whether TMDB's film is the one Biletinial lists. A title search alone takes
 * Kieślowski's Dekalog for a 2021 film of the same name, so: runtimes within
 * 15 minutes, and a director in common. Biletinial's director line also names
 * the cinematographer, so any one shared name will do; where it gives none,
 * TMDB's director has to appear in the synopsis instead.
 */
function sameFilm(d, page, directors) {
  const runtime = minutes(page.duration);
  if (runtime && d.runtime && Math.abs(d.runtime - runtime) > 15) return false;
  if (!directors.length) return true;
  const named = norm(page.director);
  if (named) return directors.some((n) => named.includes(norm(n)));
  const text = norm(page.description);
  return !text || directors.some((n) => text.includes(norm(n).split(" ").pop()));
}

async function lookup(title, page, auth) {
  const tmdb = (p) => getJson(`${API}${p}`, { Authorization: `Bearer ${auth}` });
  const found = await tmdb(`/search/movie?query=${encodeURIComponent(title)}&language=tr-TR&region=TR`);
  const hit = pick(title, found.results ?? []);
  if (!hit) return null;
  // English for the text, Turkish asked for separately where it matters (the poster).
  const d = await tmdb(`/movie/${hit.id}?language=en-US&append_to_response=credits,videos,external_ids`);
  const directors = (d.credits?.crew ?? []).filter((p) => p.job === "Director").map((p) => p.name);
  if (!sameFilm(d, page, directors)) return null;
  const imdbId = d.external_ids?.imdb_id || d.imdb_id || undefined;
  const cast = (d.credits?.cast ?? []).slice(0, 12);
  return {
    tmdbId: d.id,
    originalTitle: d.original_title,
    englishTitle: d.title,
    year: Number.parseInt(d.release_date, 10) || undefined,
    overviewEn: d.overview || undefined,
    genresEn: (d.genres ?? []).map((g) => g.name),
    runtime: d.runtime || undefined,
    director: directors.join(", ") || undefined,
    cast: cast.map((p) => p.name),
    castPhotos: Object.fromEntries(
      cast.filter((p) => p.profile_path).map((p) => [p.name, `${IMG}w185${p.profile_path}`]),
    ),
    // The Turkish poster when TMDB has one: the search ran in tr-TR.
    poster: hit.poster_path ? `${IMG}w500${hit.poster_path}` : undefined,
    backdrop: d.backdrop_path ? `${IMG}w1280${d.backdrop_path}` : undefined,
    trailer: trailerUrl(d.videos?.results),
    imdbId,
    imdbRating: imdbId ? await imdbScore(imdbId) : undefined,
  };
}

/**
 * Adds TMDB fields to every film record, in place. Biletinial's own text
 * (Turkish synopsis, genre, its cast with photos) stays; TMDB fills the
 * English side and anything Biletinial left out. Returns a report line.
 */
export async function enrichFilms(events) {
  const auth = token();
  if (!auth) return "TMDB: no TMDB_API_KEY, films left as scraped";
  let cache = {};
  try {
    cache = JSON.parse(fs.readFileSync(CACHE_FILE, "utf8"));
  } catch {}

  const films = events.filter((e) => e.kind === "film");
  const titles = [...new Set(films.map((e) => e.sourceTitle || e.title))];
  const misses = [];
  let fetched = 0;
  for (const title of titles) {
    const key = norm(title);
    const cached = cache[key];
    if (!cached || Date.now() - cached.at > FRESH_MS) {
      const page = films.find((e) => (e.sourceTitle || e.title) === title);
      try {
        cache[key] = { at: Date.now(), data: await lookup(title, page, auth) };
        fetched++;
      } catch (err) {
        // Keep a stale entry over nothing; TMDB being down shouldn't strip films.
        if (!cached) misses.push(`${title} (${err.message})`);
        continue;
      }
    }
    if (!cache[key].data) misses.push(title);
  }

  fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true });
  fs.writeFileSync(`${CACHE_FILE}.tmp`, JSON.stringify(cache));
  fs.renameSync(`${CACHE_FILE}.tmp`, CACHE_FILE);

  for (const e of films) {
    const t = cache[norm(e.sourceTitle || e.title)]?.data;
    if (!t) continue;
    const local = norm(e.sourceTitle || e.title);
    if (t.originalTitle && norm(t.originalTitle) !== local) e.originalTitle = t.originalTitle;
    if (t.englishTitle && norm(t.englishTitle) !== local && t.englishTitle !== t.originalTitle)
      e.englishTitle = t.englishTitle;
    for (const k of ["tmdbId", "overviewEn", "backdrop", "poster", "imdbId", "imdbRating"])
      if (t[k] !== undefined) e[k] = t[k];
    if (t.genresEn?.length) e.genreEn = t.genresEn.join(", ");
    if (t.year) e.imdbYear = t.year;
    if (t.imdbId) e.imdbUrl = `https://www.imdb.com/title/${t.imdbId}/`;
    if (t.trailer && !e.trailer) e.trailer = t.trailer;
    // Biletinial's credits are already there for most films; TMDB fills gaps.
    if (!e.director && t.director) e.director = t.director;
    if (!e.cast?.length && t.cast.length) {
      e.cast = t.cast;
      e.castPhotos = t.castPhotos;
    }
    if (!e.duration && t.runtime) e.duration = `PT${t.runtime}M`;
  }
  return `TMDB: ${titles.length - misses.length}/${titles.length} films matched, ${fetched} looked up` +
    (misses.length ? `\n  no match: ${misses.join(", ")}` : "");
}
