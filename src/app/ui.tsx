"use client";

/**
 * The pieces shared by the day view and the per-venue view: date formatting,
 * the payload's small awkwardnesses (ISO durations, comma-joined times,
 * full-resolution posters) and the tile/dialog pair that renders one title.
 */

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  CATEGORY_META,
  categoryOf,
  imdbThumb,
  META,
  showOf,
  venueSlug,
  type Category,
  type Ev,
  type Show,
} from "./data";
import { CATEGORY_ICON } from "./icons";
import { useBooked, useLiked, useTicketFor } from "@/lib/booked";
import { useFriendLikes } from "@/lib/friends";
import { boughtKey, likeKey, toggleMark } from "@/lib/marks";
import { kindLabel, LOCALE, translate, useT, type Lang, type T } from "./i18n";

export function fmt(iso: string, opts: Intl.DateTimeFormatOptions, lang: Lang = "en") {
  return new Date(`${iso}T12:00:00`).toLocaleDateString(LOCALE[lang], opts);
}

/**
 * "Wed, 9 Sep" / "9 Ara Çar" — composed by hand because en-GB renders
 * "Wed 9 Sept", no comma, and Turkish puts the weekday last.
 */
export const longDay = (iso: string, lang: Lang = "en") => {
  const d = new Date(`${iso}T12:00:00`);
  const loc = lang === "tr" ? "tr-TR" : "en-US";
  const weekday = d.toLocaleDateString(loc, { weekday: "short" });
  const month = d.toLocaleDateString(loc, { month: "short" });
  return lang === "tr" ? `${d.getDate()} ${month} ${weekday}` : `${weekday}, ${d.getDate()} ${month}`;
};


/** "Today" and "Tomorrow" for the next two days, the date after that. */
export const relativeDay = (iso: string, today: string | null | undefined, lang: Lang = "en") => {
  if (today) {
    const t = translate(lang);
    if (iso === today) return t("today");
    const next = new Date(`${today}T12:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    if (iso === next.toISOString().slice(0, 10)) return t("tomorrow");
  }
  return longDay(iso, lang);
};

/** "8 – 14 September 2026", collapsing the month/year when both ends share one. */
export const rangeLabel = (start: string, end: string, lang: Lang = "en") => {
  const sameMonth = start.slice(0, 7) === end.slice(0, 7);
  // A range across New Year needs both years, or "6 December" reads as 2027.
  const sameYear = start.slice(0, 4) === end.slice(0, 4);
  const left = sameMonth
    ? fmt(start, { day: "numeric" }, lang)
    : fmt(start, sameYear ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" }, lang);
  return `${left} – ${fmt(end, { day: "numeric", month: "short", year: "numeric" }, lang)}`;
};


export function Icon({ cat, className = "h-4 w-4" }: { cat: Category; className?: string }) {
  const Glyph = CATEGORY_ICON[cat];
  return <Glyph className={`shrink-0 ${className}`} />;
}


function CheckIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" className={className} aria-hidden="true">
      <path
        fillRule="evenodd"
        d="M16.7 5.3a1 1 0 0 1 0 1.4l-7.5 7.5a1 1 0 0 1-1.4 0L3.3 9.7a1 1 0 1 1 1.4-1.4l3.8 3.8 6.8-6.8a1 1 0 0 1 1.4 0Z"
        clipRule="evenodd"
      />
    </svg>
  );
}

function ClockIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      className={className}
      aria-hidden="true"
    >
      <circle cx="10" cy="10" r="7.2" />
      <path d="M10 6v4.3l2.8 1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ChevronIcon({ dir, className = "h-4 w-4" }: { dir: -1 | 1; className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      className={className}
      aria-hidden="true"
    >
      <path
        d={dir === 1 ? "m8 5 5 5-5 5" : "m12 5-5 5 5 5"}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** "price unavailable" is the payload saying it doesn't know — not a price to print. */
export const realPrice = (p?: string) =>
  p && !/unavailable|unknown|n\/a/i.test(p) ? p : undefined;

/** `times` supersedes `time`; `time` may itself be a comma-joined list. */
export const sessionTimes = (e: Ev) =>
  e.times?.length ? e.times : e.time ? e.time.split(",").map((t) => t.trim()) : [];

/** The date never changes mid-session in practice, so nothing to subscribe to. */
const subscribeNever = () => () => {};

/** Today in Istanbul, regardless of where the browser is. */
const todayInPayloadZone = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: META.timezone ?? "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

/**
 * Client-only: these pages are statically built, so the build date must never be
 * baked in. The server snapshot is null, so prerendered HTML shows every day and
 * hydration then drops the ones already gone.
 */
export const useToday = () =>
  useSyncExternalStore(subscribeNever, todayInPayloadZone, () => null);

/** Options for one title on one day — usually a single venue, sometimes several. */
export type Group = Ev[];

/**
 * Bucket events by day and collapse each title into one tile, since the same
 * film plays several cinemas on the same evening. Best-reviewed first, then
 * earliest — time only breaks ties. Booked state is per viewer (signed in, or
 * the owner's tickets), so it marks tiles but doesn't reorder the shared page.
 */
const CATEGORY_RANK = Object.fromEntries(
  (Object.keys(CATEGORY_META) as Category[]).map((c, i) => [c, i]),
) as Record<Category, number>;

export function groupByDay(events: Ev[], days: string[]): Map<string, Group[]> {
  const raw = new Map<string, Ev[]>(days.map((d) => [d, []]));
  for (const e of events) for (const d of e.days) raw.get(d)?.push(e);

  const first = (g: Group) => sessionTimes(g[0])[0] ?? "99:99";

  const out = new Map<string, Group[]>();
  for (const [day, list] of raw) {
    const byTitle = new Map<string, Group>();
    for (const e of list) {
      const key = e.title.trim().toLowerCase();
      const group = byTitle.get(key);
      if (group) group.push(e);
      else byTitle.set(key, [e]);
    }

    const groups = [...byTitle.values()];
    // Within a group, the earliest session leads.
    for (const g of groups)
      g.sort((a, b) => (sessionTimes(a)[0] ?? "99:99").localeCompare(sessionTimes(b)[0] ?? "99:99"));
    // Stage first, then the rest in filter-chip order; within a category, best rated, then earliest.
    groups.sort(
      (a, b) =>
        CATEGORY_RANK[categoryOf(a[0].kind)] - CATEGORY_RANK[categoryOf(b[0].kind)] ||
        score(b[0]) - score(a[0]) ||
        first(a).localeCompare(first(b)),
    );
    out.set(day, groups);
  }
  return out;
}

/**
 * A 0–1 score for ranking. IMDb is out of 10 and the local rating out of 5, so
 * both are normalised before comparing. Unscored events sort last.
 */
export function score(e: Ev): number {
  const imdb = e.imdbRating ? Number.parseFloat(e.imdbRating) : NaN;
  if (Number.isFinite(imdb)) return imdb / 10;
  if (e.tiyatrolarRating) return e.tiyatrolarRating / 10;
  const local = e.rating ? Number.parseFloat(e.rating) : NaN;
  if (Number.isFinite(local)) return local / 5;
  return -1;
}

/** "PT1H30M00S" → "1h 30m". Returns undefined for anything unparseable. */
export function humanDuration(iso?: string, lang: Lang = "en") {
  if (!iso) return undefined;
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?/.exec(iso);
  if (!m || (!m[1] && !m[2])) return undefined;
  // Biletinial gives films as "PT105M"; show that as 1h 45m.
  const total = Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0);
  const [h, min] = [Math.floor(total / 60), total % 60];
  const t = translate(lang);
  return [h ? t("hours", { h }) : null, min ? t("minutes", { m: min }) : null].filter(Boolean).join(" ");
}

/**
 * The text a viewer reads in their language. Biletinial's synopsis and genres
 * are Turkish; films also carry TMDB's English, so English readers get that.
 */
export const localized = (e: Ev, lang: Lang) => ({
  description: lang === "en" ? (e.overviewEn ?? e.description) : (e.description ?? e.overviewEn),
  genre: lang === "en" ? (e.genreEn ?? e.genre) : e.genre,
  /** The other name a film goes by: its original title, or the English one. */
  aka:
    lang === "en"
      ? (e.englishTitle ?? e.originalTitle ?? e.sourceTitle)
      : (e.originalTitle ?? e.sourceTitle),
});

/** The scraper's one stock note, in Turkish when wanted; anything else as written. */
const noteText = (note: string, t: T) => (/^Session times listed;/.test(note) ? t("sessionNote") : note);

function StarIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" className={className} aria-hidden="true">
      <path d="M10 1.8l2.5 5.1 5.6.8-4 3.9 1 5.6-5-2.6-5 2.6 1-5.6-4-3.9 5.6-.8L10 1.8Z" />
    </svg>
  );
}

/** The IMDb score, linking out to the title's page. */
function ImdbBlock({ e }: { e: Ev }) {
  const { lang, t } = useT();
  if (!e.imdbRating) return null;
  const body = (
    <>
      <span className="rounded bg-[#f5c518] px-1.5 py-0.5 text-[11px] font-bold tracking-tight text-black">
        IMDb
      </span>
      <StarIcon className="h-4 w-4 text-[#f5c518]" />
      <span className="font-semibold text-white">{e.imdbRating}</span>
      <span className="text-neutral-500">/10</span>
      {e.imdbVotes ? (
        <span className="text-neutral-500">
          · {t("votes", { n: new Intl.NumberFormat(LOCALE[lang]).format(e.imdbVotes) })}
        </span>
      ) : null}
    </>
  );
  const cls = "inline-flex items-center gap-1.5 text-sm";
  return e.imdbUrl ? (
    <a
      href={e.imdbUrl}
      target="_blank"
      rel="noreferrer"
      className={`${cls} rounded transition hover:opacity-80`}
    >
      {body}
    </a>
  ) : (
    <span className={cls}>{body}</span>
  );
}

/** The tiyatrolar.com.tr audience score ("alkış"), linking out to the play's page. */
function TiyatrolarBlock({ e }: { e: Ev }) {
  const { lang, t } = useT();
  if (!e.tiyatrolarRating) return null;
  const n = new Intl.NumberFormat(LOCALE[lang], { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return (
    <a
      href={e.tiyatrolarUrl}
      target="_blank"
      rel="noreferrer"
      className="inline-flex flex-wrap items-center gap-1.5 whitespace-nowrap rounded text-sm transition hover:opacity-80"
    >
      <span className="rounded bg-[#c8102e] px-1.5 py-0.5 text-[11px] font-bold tracking-tight text-white">
        tiyatrolar
      </span>
      <span className="inline-flex items-center gap-0.5">
        <StarIcon className="h-4 w-4 text-[#e8475f]" />
        <span className="font-semibold text-white">{n.format(e.tiyatrolarRating)}</span>
      </span>
      <span className="text-neutral-500">/10</span>
      {e.tiyatrolarVotes ? (
        <span className="text-neutral-500">
          · {t("votes", { n: new Intl.NumberFormat(LOCALE[lang]).format(e.tiyatrolarVotes) })}
        </span>
      ) : null}
    </a>
  );
}

/** Synopsis clamped to three lines, expandable — some run to 1,300 characters. */
function Synopsis({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const { t } = useT();
  return (
    <div className="mt-4">
      <p className={`whitespace-pre-line text-sm leading-relaxed text-neutral-300 ${open ? "" : "line-clamp-3"}`}>
        {text}
      </p>
      {text.length > 180 && (
        <button
          onClick={() => setOpen((v) => !v)}
          className="mt-1 text-xs text-neutral-400 underline underline-offset-4 hover:text-white"
        >
          {open ? t("less") : t("more")}
        </button>
      )}
    </div>
  );
}

export const posterOf = (e: Ev) => (e.imdbImage ? imdbThumb(e.imdbImage) : (e.poster ?? e.image));

/** Listings for one day, earliest session first. */
export const listingsOn = (show: Show, day: string) =>
  show.listings
    .filter((e) => e.days.includes(day))
    .sort((a, b) => (sessionTimes(a)[0] ?? "99:99").localeCompare(sessionTimes(b)[0] ?? "99:99"));

const NO_FRIENDS: string[] = [];

/** A friend's like. Material Symbols "cruelty_free" (Apache 2.0). */
function RabbitIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 -960 960 960" fill="currentColor" className={className} aria-hidden="true">
      <path d="M384-96q-70 0-119-49t-49-119q0-32 12.5-60.5T264-374q15-14 29-26.5t26-28.5q-51-77-77-156.5T216-744q0-56 18-88t50-32q45 0 91 40t74 104q13 29 20 48.5t11 36.5q3-15 10-33.5t22-51.5q30-65 74.5-104.5T676-864q32 0 50 32t18 88q0 80-26 160t-77 155q12 16 22 25.5t24 20.5q29 24 43 54t14 65q0 70-49 119T576-96q-41 0-68.5-9.5L480-115l-27.5 9.5Q425-96 384-96Zm0-72q23 0 46-6.5t44-18.5q-14-5-23-15.5t-9-21.5q0-8 11-14t27-6q16 0 27 6t11 14q0 11-9 21.5T486-193q21 12 44 18.5t46 6.5q40 0 68-28t28-68q0-18-10.5-36T628-338q-13-11-25.5-24.5T576-395q-17-23-39.5-32.5T480-437q-35 0-57.5 9.5T384-395q-11 15-23.5 29T332-338q-23 20-33.5 38T288-264q0 40 28 68t68 28Zm38-130q-8 0-13.5-8t-5.5-20q0-13 5.5-21t13.5-8q9 0 14.5 8t5.5 21q0 12-6 20t-14 8Zm116 0q-8 0-14-8t-6-20q0-13 5.5-21t14.5-8q8 0 13.5 8t5.5 21q0 12-5.5 20t-13.5 8ZM371-480q13-8 27-14.5t29-9.5q-2-44-10.5-86.5T391-673q-18-42-40-70t-57-48q-3 10-4.5 21.5T288-744q0 62 19 127t64 137Zm218 0q45-72 64-138t19-126q0-14-1.5-25.5T666-791q-35 21-57.5 49T568-672q-17 39-24.5 81T533-504q17 3 31 9t25 15Z" />
    </svg>
  );
}

function HeartIcon({ filled, className = "h-4 w-4" }: { filled?: boolean; className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.7"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M10 16.5s-6.5-3.9-6.5-8.6A3.6 3.6 0 0 1 10 5.6a3.6 3.6 0 0 1 6.5 2.3c0 4.7-6.5 8.6-6.5 8.6Z"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Like toggle for a show. Works signed out too; signing in syncs it. */
function LikeButton({ show }: { show: Show }) {
  const liked = useLiked()(show.slug);
  const { t } = useT();
  return (
    <button
      onClick={() => toggleMark(likeKey(show.slug), "like")}
      aria-pressed={liked}
      className={`${pill} ring-1 ring-inset ${
        liked
          ? "bg-rose-500/15 text-rose-300 ring-rose-400/40 hover:bg-rose-500/25"
          : "bg-white/10 text-white ring-white/15 hover:bg-white/15"
      }`}
    >
      <HeartIcon filled={liked} />
      {liked ? t("liked") : t("like")}
    </button>
  );
}

/**
 * Native share sheet where there is one (phones, Safari), clipboard otherwise.
 * Returns the label to show on the button so the user sees it worked.
 */
export function useShare(path: string, title: string) {
  const [state, setState] = useState<"idle" | "copied">("idle");
  const { t } = useT();
  const share = async () => {
    const url = new URL(path, window.location.origin).toString();
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch (err) {
        // The user dismissing the sheet is not a failure worth a fallback.
        if ((err as Error).name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setState("copied");
      setTimeout(() => setState("idle"), 1800);
    } catch {
      window.prompt(t("copyLink"), url);
    }
  };
  return { share, label: state === "copied" ? t("linkCopied") : t("share") };
}

function ShareIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" className={className} aria-hidden="true">
      <path d="M10 2.5v10M6.5 6 10 2.5 13.5 6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M6 9H5a1.5 1.5 0 0 0-1.5 1.5v5A1.5 1.5 0 0 0 5 17h10a1.5 1.5 0 0 0 1.5-1.5v-5A1.5 1.5 0 0 0 15 9h-1" strokeLinecap="round" />
    </svg>
  );
}

function ExternalIcon({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true">
      <path d="M8 4H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-3M11 4h5v5M16 4l-7 7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function PinIcon({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" className={className} aria-hidden="true">
      <path d="M10 17.5s5.5-5 5.5-9.5a5.5 5.5 0 1 0-11 0c0 4.5 5.5 9.5 5.5 9.5Z" strokeLinejoin="round" />
      <circle cx="10" cy="8" r="2" />
    </svg>
  );
}

const pill =
  "inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-medium transition";

/** Poster, title, facts and actions — the top of both the dialog and the page. */
function Hero({
  show,
  e,
  onClose,
  inDialog,
}: {
  show: Show;
  e: Ev;
  onClose?: () => void;
  inDialog: boolean;
}) {
  const cat = categoryOf(e.kind);
  const meta = CATEGORY_META[cat];
  const poster = posterOf(e);
  const href = `/event/${show.slug}`;
  const { share, label } = useShare(href, `${show.title} — ${META.city}`);
  const isBooked = useBooked();
  const mine = show.listings.find((o) => isBooked(o) && o.url);
  const ticket = mine ?? show.listings.find((o) => o.url);
  const { lang, t } = useT();
  const text = localized(e, lang);
  const facts = [
    e.imdbYear ? String(e.imdbYear) : null,
    text.genre,
    humanDuration(e.duration, lang),
    e.ageLimit,
  ].filter(Boolean) as string[];
  const original =
    text.aka && text.aka.trim().toLowerCase() !== show.title.toLowerCase() ? text.aka : undefined;

  return (
    <div
      className={`relative overflow-hidden ${
        inDialog ? "" : "rounded-3xl bg-neutral-900 ring-1 ring-inset ring-white/10"
      }`}
    >
      {/* A film's backdrop fills the header, as on the TV launcher; without one, the
          poster, blown up and blurred, tints it to match the title. */}
      {e.backdrop ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={e.backdrop}
            alt=""
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-full w-full object-cover object-top opacity-60"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-neutral-900/80 via-neutral-900/30 to-transparent" />
        </>
      ) : poster && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={poster}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 h-full w-full scale-125 object-cover opacity-35 blur-3xl"
        />
      )}
      <div
        className={`absolute inset-0 bg-gradient-to-b ${
          e.backdrop ? "from-neutral-900/10 via-neutral-900/50" : "from-neutral-900/30 via-neutral-900/70"
        } to-neutral-900`}
      />

      {onClose && (
        <button
          onClick={onClose}
          aria-label={t("close")}
          autoFocus
          className="absolute right-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-black/40 text-neutral-300 ring-1 ring-white/15 backdrop-blur transition hover:bg-black/60 hover:text-white"
        >
          ✕
        </button>
      )}

      <div className={`relative flex gap-5 ${inDialog ? "p-5 pt-6 sm:p-7" : "p-5 sm:p-8"}`}>
        <div
          className={`shrink-0 overflow-hidden rounded-2xl bg-white/5 shadow-2xl shadow-black/60 ring-1 ring-white/15 ${
            inDialog ? "w-28 sm:w-36" : "w-36 sm:w-56"
          } aspect-[2/3]`}
        >
          {poster ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={poster} alt="" className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-white/[0.1] to-white/[0.02]">
              <Icon cat={cat} className={`h-12 w-12 opacity-50 ${meta.text}`} />
            </div>
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col justify-end pr-8 sm:pr-0">
          <span
            className={`inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium capitalize ring-1 ring-inset ${meta.chip}`}
          >
            <Icon cat={cat} className="h-4 w-4" />
            {kindLabel(e.kind, lang)}
          </span>
          <h2
            className={`mt-2 font-semibold leading-[1.1] tracking-tight text-white ${
              inDialog ? "text-2xl sm:text-3xl" : "text-3xl sm:text-5xl"
            }`}
          >
            {show.title}
          </h2>
          {original && <p className="mt-1 text-sm italic text-neutral-400">{original}</p>}
          {facts.length > 0 && (
            <p className="mt-2 text-sm text-neutral-300">{facts.join("  ·  ")}</p>
          )}
          {e.imdbRating && (
            <div className="mt-2">
              <ImdbBlock e={e} />
            </div>
          )}
          {!e.imdbRating && e.tiyatrolarRating && (
            <div className="mt-2">
              <TiyatrolarBlock e={e} />
            </div>
          )}
        </div>
      </div>

      {/* Actions: the one thing you came for first, then sharing */}
      <div className={`relative flex flex-wrap gap-2 ${inDialog ? "px-5 pb-5 sm:px-7" : "px-5 pb-5 sm:px-8 sm:pb-8"}`}>
        {ticket?.url && (
          <a
            href={ticket.url}
            target="_blank"
            rel="noreferrer"
            className={`${pill} bg-white text-neutral-950 hover:bg-neutral-200`}
          >
            {mine ? t("yourTickets") : t("getTickets")}
            <ExternalIcon />
          </a>
        )}
        <LikeButton show={show} />
        <button
          onClick={share}
          className={`${pill} bg-white/10 text-white ring-1 ring-inset ring-white/15 hover:bg-white/15`}
        >
          <ShareIcon />
          {label}
        </button>
        {e.trailer && (
          <a
            href={e.trailer}
            target="_blank"
            rel="noreferrer"
            className={`${pill} text-neutral-300 ring-1 ring-inset ring-white/15 hover:bg-white/5 hover:text-white`}
          >
            ▶ {t("trailer")}
          </a>
        )}
        {inDialog && (
          <Link
            href={href}
            // The URL already says this page; swap the dialog's entry for the real one.
            replace
            className={`${pill} text-neutral-400 hover:text-white`}
          >
            {t("openPage")} →
          </Link>
        )}
      </div>
    </div>
  );
}

const CAST_SHOWN = 12;

/** Synopsis and credits. */
function About({ e }: { e: Ev }) {
  const cast = (e.cast ?? []).map((c) => c.replace(/\s+/g, " ").trim()).filter(Boolean);
  const { lang, t } = useT();
  const description = localized(e, lang).description;
  if (!description && !e.director && cast.length === 0) return null;
  return (
    <section>
      {/* Keyed so switching language resets the expanded state with the text */}
      {description && <Synopsis key={lang} text={description} />}
      {(e.director || cast.length > 0) && (
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-[auto_1fr] sm:gap-x-5">
          {e.director && (
            <>
              <dt className="text-xs uppercase tracking-wider text-neutral-500 sm:pt-0.5">
                {t("director")}
              </dt>
              <dd className="-mt-2 text-neutral-200 sm:mt-0">{e.director.replace(/\s+/g, " ")}</dd>
            </>
          )}
          {cast.length > 0 && (
            <>
              <dt className="text-xs uppercase tracking-wider text-neutral-500 sm:pt-1.5">{t("cast")}</dt>
              <dd className="-mt-2 flex flex-wrap gap-1.5 sm:mt-0">
                {cast.slice(0, CAST_SHOWN).map((c) => {
                  const photo = e.castPhotos?.[c];
                  return (
                    <span
                      key={c}
                      className={`flex items-center gap-2 rounded-full bg-white/[0.06] py-1 pr-2.5 text-neutral-300 ${photo ? "pl-1" : "pl-2.5"}`}
                    >
                      {photo && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={photo}
                          alt=""
                          loading="lazy"
                          className="h-6 w-6 shrink-0 rounded-full object-cover"
                        />
                      )}
                      {c}
                    </span>
                  );
                })}
                {cast.length > CAST_SHOWN && (
                  <span className="rounded-full px-2.5 py-1 text-neutral-500">
                    {t("nMore", { n: cast.length - CAST_SHOWN })}
                  </span>
                )}
              </dd>
            </>
          )}
        </dl>
      )}
    </section>
  );
}

/** One venue on one day: where, when, how, and the ticket link. */
function VenueCard({
  o,
  show,
  day,
  atVenue,
  replace,
}: {
  o: Ev;
  show: Show;
  day: string;
  atVenue?: string;
  replace?: boolean;
}) {
  const times = sessionTimes(o);
  const price = realPrice(o.price);
  const slug = venueSlug(o.venue ?? "");
  const unavailable = o.availability && !/^(available|listed)$/.test(o.availability);
  const booked = useBooked()(o, day);
  // Tickets found in your email can't be unmarked here; the daily job owns those.
  const ticket = useTicketFor()(o, day);
  const { t } = useT();
  return (
    <li
      className={`rounded-2xl p-4 ${
        booked ?"bg-emerald-400/10 ring-1 ring-inset ring-emerald-400/40" : "bg-white/[0.04] ring-1 ring-inset ring-white/[0.06]"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium text-white">
            {o.venue}
            {o.hall && <span className="font-normal text-neutral-400"> · {o.hall}</span>}
          </p>
          <p className="mt-0.5 flex items-center gap-1 text-xs text-neutral-500">
            {o.area && (
              <>
                <PinIcon />
                {o.area}
              </>
            )}
            {slug && slug !== atVenue && (
              <Link
                href={`/venue/${slug}`}
                replace={replace}
                className="ml-1 underline-offset-4 transition hover:text-neutral-300 hover:underline"
              >
                {o.area ? "· " : ""}{t("venueProgramme")}
              </Link>
            )}
          </p>
        </div>
        {booked ? (
          <span className="shrink-0 rounded-full bg-emerald-400 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-neutral-950">
            {t("booked")}
          </span>
        ) : price ? (
          <span className="shrink-0 text-sm font-medium text-neutral-300">{price}</span>
        ) : null}
      </div>

      {times.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {times.map((t) => (
            <span
              key={t}
              className="rounded-lg bg-white/10 px-2.5 py-1 font-mono text-sm text-white"
            >
              {t}
            </span>
          ))}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-neutral-400">
          {[...(o.formats ?? []), unavailable ? o.availability!.replace(/_/g, " ") : null]
            .filter(Boolean)
            .join(" · ")}
        </span>
        <span className="flex flex-wrap items-center gap-2">
        {ticket ? (
          ticket.seats && <span className="font-medium text-emerald-300">{t("seats", { s: ticket.seats })}</span>
        ) : (
          <button
            onClick={() => toggleMark(boughtKey(show.slug, day, slug), "bought")}
            aria-pressed={booked}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 font-medium ring-1 ring-inset transition ${
              booked
                ? "text-emerald-300 ring-emerald-400/40 hover:bg-emerald-400/10"
                : "text-neutral-300 ring-white/15 hover:bg-white/10 hover:text-white"
            }`}
          >
            <CheckIcon className="h-3 w-3" />
            {booked ? t("bought") : t("iBought")}
          </button>
        )}
        {o.url ? (
          <a
            href={o.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1.5 font-medium text-white transition hover:bg-white/20"
          >
            {t("tickets")} <ExternalIcon className="h-3 w-3" />
          </a>
        ) : (
          <span className="text-neutral-600">{t("noTicketLink")}</span>
        )}
        </span>
      </div>
    </li>
  );
}

function DayTabs({
  days,
  day,
  onPick,
}: {
  days: string[];
  day: string;
  onPick: (d: string) => void;
}) {
  const { lang } = useT();
  if (days.length < 2) return null;
  return (
    <div role="tablist" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
      {days.map((d) => {
        const on = d === day;
        return (
          <button
            key={d}
            role="tab"
            aria-selected={on}
            onClick={() => onPick(d)}
            className={`shrink-0 rounded-xl px-3 py-1.5 text-sm transition ${
              on
                ? "bg-white text-neutral-950"
                : "text-neutral-400 ring-1 ring-inset ring-white/10 hover:text-white"
            }`}
          >
            {longDay(d, lang)}
          </button>
        );
      })}
    </div>
  );
}

/** Where and when: every venue for the chosen day(s). */
function Schedule({
  show,
  days,
  atVenue,
  wide,
  replace,
}: {
  show: Show;
  days: string[];
  atVenue?: string;
  /** Lay venue cards out in columns — the page with no side column. */
  wide?: boolean;
  /** Links replace the dialog's history entry instead of stacking on it. */
  replace?: boolean;
}) {
  const { lang } = useT();
  return (
    <div className="space-y-6">
      {days.map((d) => (
        <div key={d}>
          {days.length > 1 && (
            <h4 className="mb-2 text-sm font-semibold text-neutral-300">{longDay(d, lang)}</h4>
          )}
          <ul className={`grid gap-2 ${wide ? "md:grid-cols-2 xl:grid-cols-3" : ""}`}>
            {listingsOn(show, d).map((o, i) => (
              <VenueCard key={`${o.venue}-${i}`} o={o} show={show} day={d} atVenue={atVenue} replace={replace} />
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

const sectionLabel = "text-xs font-medium uppercase tracking-widest text-neutral-500";

/** Days a show still has to come; before hydration, all of them. */
function useUpcoming(show: Show) {
  const today = useToday();
  return useMemo(() => {
    const left = show.days.filter((d) => !today || d >= today);
    return left.length ? left : show.days;
  }, [show, today]);
}

/** Modal detail for one show, opened on a particular day. */
export function EventDialog({
  show,
  day: initialDay,
  onClose,
  atVenue,
}: {
  show: Show;
  day?: string;
  onClose: () => void;
  /** Slug of the venue being browsed — it gets no link back to itself. */
  atVenue?: string;
}) {
  const days = useUpcoming(show);
  const [day, setDay] = useState(
    initialDay && show.days.includes(initialDay) ? initialDay : days[0],
  );
  const listings = listingsOn(show, day);
  const e = listings[0] ?? show.listings[0];
  const { lang, t } = useT();

  /**
   * The address bar follows the dialog: opening it pushes the event's own URL,
   * so copying the URL, refreshing or sharing lands on that event's page. Back
   * closes the dialog rather than leaving the list, and closing it any other
   * way steps history back so no stale event entry is left behind.
   */
  const href = `/event/${show.slug}`;
  const pushed = useRef(false);

  useEffect(() => {
    // Guarded so a double-run effect (dev StrictMode) doesn't push twice.
    if (window.location.pathname !== href) {
      window.history.pushState(null, "", href);
      pushed.current = true;
    }
    const onPop = () => {
      if (window.location.pathname !== href) onClose();
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [href, onClose]);

  const close = useCallback(() => {
    // popstate then fires and calls onClose.
    if (pushed.current && window.location.pathname === href) window.history.back();
    else onClose();
  }, [href, onClose]);

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => ev.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    // Stop the page scrolling underneath the sheet.
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [close]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={show.title}
      onClick={close}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm ist-fade sm:items-center sm:p-6"
    >
      <div
        onClick={(ev) => ev.stopPropagation()}
        className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl border border-white/15 bg-neutral-900 shadow-2xl shadow-black/80 [scrollbar-width:thin] ist-up sm:rounded-3xl"
      >
        <Hero show={show} e={e} onClose={close} inDialog />

        <div className="space-y-7 px-5 pb-7 pt-2 sm:px-7">
          <section>
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <h3 className={sectionLabel}>{t("whereWhen")}</h3>
              <span className="text-xs text-neutral-500">
                {days.length > 1 ? t("nDays", { n: days.length }) : longDay(day, lang)}
              </span>
            </div>
            <DayTabs days={days} day={day} onPick={setDay} />
            <div className="mt-3">
              <Schedule show={show} days={[day]} atVenue={atVenue} replace />
            </div>
          </section>

          {(e.description || e.overviewEn || e.director || e.cast?.length) && (
            <section>
              <h3 className={`${sectionLabel} mb-1`}>{t("about")}</h3>
              <About e={e} />
            </section>
          )}

          {e.note && <p className="text-xs leading-relaxed text-neutral-600">{noteText(e.note, t)}</p>}
        </div>
      </div>
    </div>
  );
}

/** The same detail, as a standalone page — what a shared link opens. */
export function EventPage({ show }: { show: Show }) {
  const days = useUpcoming(show);
  const e = listingsOn(show, days[0])[0] ?? show.listings[0];
  const hasAbout = !!(e.description || e.overviewEn || e.director || e.cast?.length);
  const { lang, t } = useT();
  return (
    <div className="space-y-10">
      <Hero show={show} e={e} inDialog={false} />
      {/* Without a synopsis there's nothing for a side column, so the schedule spreads out */}
      <div className={`grid gap-10 ${hasAbout ? "lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]" : ""}`}>
        <section>
          <div className="mb-3 flex items-baseline justify-between">
            <h3 className={sectionLabel}>{t("whereWhen")}</h3>
            <span className="text-xs text-neutral-500">
              {days.length > 1 ? rangeLabel(days[0], days[days.length - 1], lang) : longDay(days[0], lang)}
            </span>
          </div>
          <Schedule show={show} days={days} wide={!hasAbout} />
          {!hasAbout && e.note && (
            <p className="mt-6 text-xs leading-relaxed text-neutral-600">{noteText(e.note, t)}</p>
          )}
        </section>
        {hasAbout && (
          <section>
            <h3 className={`${sectionLabel} mb-1`}>{t("about")}</h3>
            <About e={e} />
            {e.note && <p className="mt-6 text-xs leading-relaxed text-neutral-600">{noteText(e.note, t)}</p>}
          </section>
        )}
      </div>
    </div>
  );
}


/** Corner brightness per poster URL: true = light. Shared so each poster is sampled once. */
const cornerTone = new Map<string, boolean>();

/**
 * Whether the top-left corner of a poster (where the liked badge sits) is light.
 * Samples a separate CORS-enabled copy of the image, so the visible <img> is
 * untouched; until it knows (or if the host refuses), the poster counts as dark.
 */
function useLightCorner(src: string | undefined, enabled: boolean) {
  // Bumped when a sample lands, so the cache read below re-runs.
  const [, setSampled] = useState(0);
  useEffect(() => {
    if (!src || !enabled || cornerTone.has(src)) return;
    let live = true;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const c = document.createElement("canvas");
        c.width = 16;
        c.height = 16;
        const ctx = c.getContext("2d", { willReadFrequently: true });
        if (!ctx) return;
        // The badge covers roughly the first quarter across and a sixth down.
        const w = img.naturalWidth * 0.25;
        const h = img.naturalHeight * 0.16;
        ctx.drawImage(img, 0, 0, w, h, 0, 0, 16, 16);
        const d = ctx.getImageData(0, 0, 16, 16).data;
        let sum = 0;
        for (let i = 0; i < d.length; i += 4) sum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
        const isLight = sum / (d.length / 4) > 150;
        cornerTone.set(src, isLight);
        if (live) setSampled((n) => n + 1);
      } catch {
        cornerTone.set(src, false);
      }
    };
    img.src = src;
    return () => {
      live = false;
    };
  }, [src, enabled]);
  return src ? cornerTone.get(src) ?? false : false;
}

/** The visual body of a tile: poster, then title, venue and times. */
function TileBody({
  e,
  extra = 0,
  subtitle,
  booked = false,
  liked = false,
  friends = NO_FRIENDS,
}: {
  e: Ev;
  extra?: number;
  booked?: boolean;
  liked?: boolean;
  /** Friends who liked this show, shown to you alone (lib/friends.ts). */
  friends?: string[];
  /** Replaces the venue line where the venue is already obvious from context. */
  subtitle?: string;
}) {
  const cat = categoryOf(e.kind);
  const times = sessionTimes(e);
  const price = realPrice(e.price);
  const meta = CATEGORY_META[cat];
  const { lang, t } = useT();
  const text = localized(e, lang);
  // No score here — it has its own chip on the times row, above.
  const details = [text.genre, humanDuration(e.duration, lang)].filter(Boolean);
  // Biletinial's 3:4 poster fits the tile; TMDB's 2:3 one only when there's no other.
  const image = e.image ?? e.poster;
  const lightCorner = useLightCorner(image, (liked || friends.length > 0) && !booked);

  const art = image ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={image}
      alt=""
      loading="lazy"
      className="h-full w-full object-cover"
    />
  ) : (
    <div
      aria-hidden="true"
      className="flex h-full w-full items-center justify-center bg-gradient-to-br from-white/[0.08] to-white/[0.02]"
    >
      <Icon cat={cat} className={`h-12 w-12 opacity-40 ${meta.text}`} />
    </div>
  );

  return (
    <>
      {/* 3:4 matches the source posters (600x800), so nothing gets cropped.
          Card styling follows the TV launcher: a hairline edge and a wide soft shadow
          at rest; hover/focus lifts it and draws a white ring outside a small gap. */}
      <div
        className={`relative aspect-[3/4] w-full overflow-hidden rounded-md bg-neutral-900 ${
          booked
            ? "shadow-[0_18px_40px_-14px_rgba(16,185,129,0.45)]"
            : liked
              ? // On its panel the poster needs no lift of its own: just the hairline.
                "shadow-[0_0_0_1px_rgba(255,255,255,0.15)]"
              : "shadow-[0_0_0_1px_rgba(255,255,255,0.15),0_18px_40px_-14px_rgba(0,0,0,0.9)] group-hover:shadow-[0_0_0_1px_rgba(255,255,255,0.15)] group-focus-visible:shadow-[0_0_0_1px_rgba(255,255,255,0.15)]"
        }`}
      >
        {art}
        {!booked && (liked || friends.length > 0) && (
          <span className="absolute left-2 top-2 flex gap-1">
            {liked && (
              <span
                title={t("liked")}
                // Contrasts with the poster under it: white on a dark corner, near-black on a light one.
                // Same radius as the poster itself.
                className={`flex h-7 w-7 items-center justify-center rounded-md shadow-[0_2px_8px_rgba(0,0,0,0.35)] ${
                  lightCorner ? "bg-neutral-900/90 text-rose-400" : "bg-white text-rose-600"
                }`}
              >
                <HeartIcon filled className="h-4 w-4" />
              </span>
            )}
            {friends.length > 0 && (
              // A friend liked it (lib/friends.ts): only ever drawn for the one viewer they're shared with.
              <span
                title={friends.join(", ")}
                className={`flex h-7 w-7 items-center justify-center rounded-md shadow-[0_2px_8px_rgba(0,0,0,0.35)] ${
                  lightCorner ? "bg-neutral-900/90 text-violet-300" : "bg-white text-violet-600"
                }`}
              >
                <RabbitIcon className="h-4 w-4" />
              </span>
            )}
          </span>
        )}
        {booked && (
          <>
            <span
              title={t("youHaveTickets")}
              className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-emerald-950/70 backdrop-blur-[1px]"
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-400 text-neutral-950 shadow-lg shadow-emerald-900/40">
                <CheckIcon className="h-7 w-7" />
              </span>
              <span className="text-xs font-semibold uppercase tracking-widest text-emerald-100">
                {t("booked")}
              </span>
            </span>
            {/* Drawn above the overlay so the border reads as inset, not outlined */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-md ring-4 ring-inset ring-emerald-400"
            />
          </>
        )}
        {extra > 0 && (
          <span className="absolute right-2 top-2 rounded-full bg-black/75 px-2 py-1 text-xs font-semibold text-white ring-1 ring-inset ring-white/25 backdrop-blur-sm">
            +{extra}
          </span>
        )}
      </div>

      {/* Title, then where, then when. */}
      <h3
        className="mt-2.5 line-clamp-2 min-h-[1.6em] text-sm font-semibold leading-tight text-white"
        title={text.description}
      >
        {e.title}
      </h3>
      <p className="line-clamp-1 text-xs text-neutral-500">
        {subtitle ?? (extra > 0 ? t("andMore", { venue: e.venue, n: extra }) : e.venue)}
      </p>
      <div className="mt-0.5 flex h-4 items-center gap-2 overflow-hidden text-[11px] text-neutral-400">
        {times.length > 0 && (
          <span className="flex min-w-0 items-center gap-1">
            <ClockIcon className={`h-3 w-3 shrink-0 ${meta.text}`} />
            <span className="truncate font-mono tracking-tight" title={times.join(", ")}>
              {times.join(" ")}
            </span>
          </span>
        )}
        {/* Grayscale here: the row is poster-led, so the score shouldn't shout */}
        {e.imdbRating && (
          <span
            className="flex shrink-0 items-center gap-1 text-neutral-400"
            title={`IMDb ${e.imdbRating}/10`}
          >
            <span className="rounded bg-neutral-700 px-1 text-[9px] font-bold leading-4 tracking-tight text-neutral-200">
              IMDb
            </span>
            <span className="font-medium">{e.imdbRating}</span>
          </span>
        )}
        {!e.imdbRating && e.tiyatrolarRating && (
          <span
            className="flex shrink-0 items-center gap-0.5 text-neutral-400"
            title={`tiyatrolar.com.tr ${e.tiyatrolarRating}/10`}
          >
            <StarIcon className="h-3 w-3 text-neutral-500" />
            <span className="font-medium">{e.tiyatrolarRating.toFixed(1)}</span>
          </span>
        )}
        {price && <span className="shrink-0 font-medium text-neutral-300">{price}</span>}
      </div>
      {details.length > 0 && (
        <p className="mt-1 truncate text-[11px] text-neutral-500" title={text.description}>
          {details.join(" · ")}
        </p>
      )}
      {(e.availability && !/^(available|listed)$/.test(e.availability)) || !e.url ? (
        <p className="mt-1 text-xs text-neutral-600">
          {e.availability && !/^(available|listed)$/.test(e.availability)
            ? e.availability.replace(/_/g, " ")
            : t("noTicketLink")}
        </p>
      ) : null}
    </>
  );
}

/** A poster-first tile sized for a horizontally scrolled row. */
export function Tile({
  group,
  day,
  atVenue,
  subtitle,
}: {
  group: Group;
  /** The day row this tile sits in; the dialog opens on it. */
  day?: string;
  atVenue?: string;
  subtitle?: string;
}) {
  const [open, setOpen] = useState(false);
  const e = group[0];
  const extra = group.length - 1;
  const show = showOf(e);
  const close = useCallback(() => setOpen(false), []);
  const isBooked = useBooked();
  const isLiked = useLiked();
  const booked = group.some((o) => isBooked(o, day));
  const liked = !!show && isLiked(show.slug);
  const friendLikes = useFriendLikes();
  const friends = show ? friendLikes(show.slug) : NO_FRIENDS;

  // Like the launcher's cards: hover/focus puts the whole tile, poster and info,
  // on a panel with a thin white ring outside a small gap (no zoom). Padding is there at rest
  // too so nothing shifts. In a row, the tiles you're not pointing at dim.
  const className =
    "group relative w-36 shrink-0 snap-start rounded-2xl p-3.5 outline-white outline-offset-2 transition-[opacity,background-color] duration-150 ease-out focus:outline-none sm:w-60 " +
    "hover:z-10 hover:bg-neutral-800/80 hover:shadow-[0_18px_40px_-6px_rgba(0,0,0,0.95),0_6px_14px_rgba(0,0,0,0.6)] " +
    "focus-visible:z-10 focus-visible:bg-neutral-800/80 focus-visible:outline-1 focus-visible:outline-solid " +
    "group-has-[button:hover]/row:opacity-80 hover:!opacity-100";

  // Every tile opens the detail view; the ticket link lives inside it, per venue.
  return (
    <>
      <button
        onClick={() => setOpen(true)}
        // Liked tiles sit on a faint panel at rest, so they stand out in a row.
        className={`${className} text-left ${liked ? "isolate before:absolute before:inset-1 before:-z-10 before:rounded-xl before:bg-rose-900/75 before:transition-[inset,border-radius,background-color] before:duration-150 before:content-[''] hover:before:inset-0 hover:before:rounded-2xl hover:before:bg-rose-900/90 focus-visible:before:inset-0" : ""}`}
      >
        <TileBody e={e} extra={extra} subtitle={subtitle} booked={booked} liked={liked} friends={friends} />
      </button>
      {open && show && (
        <EventDialog show={show} day={day ?? e.days[0]} atVenue={atVenue} onClose={close} />
      )}
    </>
  );
}
