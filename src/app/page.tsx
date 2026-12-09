"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useBooked, useLiked } from "@/lib/booked";
import { useFriendLikes } from "@/lib/friends";
import { KafagozFooter } from "./kafagoz-footer";
import {
  showOf,
  ALL_DAYS as DAYS,
  CATEGORIES,
  CATEGORY_META,
  categoryOf,
  CINEMAS,
  DEFAULT_CATEGORIES,
  EVENTS,
  META,
  SOURCES,
  VENUES,
  type Category,
} from "./data";
import {
  ChevronIcon,
  fmt,
  groupByDay,
  Icon,
  relativeDay,
  useToday,
  Tile,
  type Group,
} from "./ui";
import { SearchButton } from "./search";
import { CATEGORY_LABEL, useT } from "./i18n";

/**
 * True while the compact filter bar should show: the in-place filters have
 * scrolled out of view and the last move was a deliberate scroll up. A small
 * jitter either way leaves it as it was; any real scroll down hides it.
 */
function useRevealOnScrollUp(anchor: RefObject<HTMLElement | null>) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    let up = 0; // distance scrolled up since the last downward move
    const onScroll = () => {
      const y = window.scrollY;
      const d = y - last;
      last = y;
      const past = (anchor.current?.getBoundingClientRect().bottom ?? 0) < 0;
      if (!past) return setShown(false);
      if (d > 4) {
        up = 0;
        setShown(false);
      } else if (d < 0) {
        up -= d;
        if (up > 24) setShown(true);
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [anchor]);
  return shown;
}

/** One day: a heading, arrow controls, and a horizontally scrolled strip of tiles. */
function DayRow({ iso, list }: { iso: string; list: Group[] }) {
  const strip = useRef<HTMLDivElement>(null);
  const { lang, t } = useT();
  const label = relativeDay(iso, useToday(), lang);
  const isLiked = useLiked();
  const friendLikes = useFriendLikes();

  // Your liked shows lead the day, then ones a friend liked; the rest keep their order
  // (sort is stable).
  const ordered = useMemo(() => {
    const rank = (g: Group) => {
      const s = showOf(g[0]);
      if (!s) return 0;
      return isLiked(s.slug) ? 2 : friendLikes(s.slug).length > 0 ? 1 : 0;
    };
    return [...list].sort((a, b) => rank(b) - rank(a));
  }, [list, isLiked, friendLikes]);

  // Scroll by most of a viewport so a nudge advances several tiles, not one.
  const scrollBy = (dir: -1 | 1) =>
    strip.current?.scrollBy({ left: dir * strip.current.clientWidth * 0.8, behavior: "smooth" });

  return (
    <section>
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-base font-semibold tracking-tight text-white sm:text-lg">
          {label}
        </h2>
        {/* Pointer affordance only — the strip is scrollable and keyboard reachable without it */}
        <div className="hidden shrink-0 gap-2 sm:flex">
          {([-1, 1] as const).map((dir) => (
            <button
              key={dir}
              onClick={() => scrollBy(dir)}
              aria-label={t(dir === 1 ? "later" : "earlier", { day: label })}
              className="flex h-9 w-9 items-center justify-center rounded-full text-neutral-300 ring-1 ring-white/15 transition hover:bg-white/5 hover:text-white"
            >
              <ChevronIcon dir={dir} />
            </button>
          ))}
        </div>
      </div>

      <div
        ref={strip}
        className="[scrollbar-color:theme(colors.neutral.800)_transparent] [scrollbar-width:thin] -mx-4 scroll-px-0.5 overflow-x-auto overflow-y-hidden px-0.5 pb-4 pt-4 sm:-mx-8 sm:-mt-1 sm:scroll-px-[18px] sm:px-[18px] sm:pb-6"
      >
        {/* Tiles overlap by 6px: each one's p-3.5 is the gutter, so a hover panel runs over
            its neighbours' edge. The scroller's padding plus that p-3.5 lines the posters up
            with the heading. */}
        <div className="group/row flex snap-x snap-mandatory items-start -space-x-1.5">
          {ordered.map((g, i) => (
            <Tile key={`${iso}-${g[0].title}-${i}`} group={g} day={iso} />
          ))}
        </div>
      </div>
    </section>
  );
}

export default function HomePage() {
  const [active, setActive] = useState<Category[]>(DEFAULT_CATEGORIES);
  const [mineOnly, setMineOnly] = useState(false);
  const today = useToday();
  const isBooked = useBooked();
  const isLiked = useLiked();
  const friendLikes = useFriendLikes();
  const { lang, t } = useT();

  /** Days still to come. Before hydration nothing is dropped, so SSR matches. */
  const days = useMemo(() => (today ? DAYS.filter((d) => d >= today) : DAYS), [today]);

  /** Liked shows (yours, or a friend's shared with you) and booked listings: what "Yours" narrows to. */
  const isMine = useCallback(
    (e: (typeof EVENTS)[number]) => {
      const slug = showOf(e)?.slug;
      return (!!slug && (isLiked(slug) || friendLikes(slug).length > 0)) || isBooked(e);
    },
    [isBooked, isLiked, friendLikes],
  );
  /** Distinct shows, not listings: a play on at three venues counts once. */
  const mineCount = useMemo(
    () =>
      new Set(
        EVENTS.filter((e) => e.days.some((d) => !today || d >= today) && isMine(e)).map(
          (e) => showOf(e)?.slug ?? e.title,
        ),
      ).size,
    [isMine, today],
  );

  const shown = useMemo(
    () =>
      EVENTS.filter(
        (e) =>
          active.includes(categoryOf(e.kind)) &&
          (!mineOnly || isMine(e)) &&
          e.days.some((d) => !today || d >= today),
      ),
    [active, today, mineOnly, isMine],
  );

  const byDay = useMemo(() => groupByDay(shown, days), [shown, days]);

  const toggle = (c: Category) =>
    setActive((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]));

  /** Counts describe what's actually listed, so they shrink as days roll off. */
  const upcoming = useMemo(
    () => EVENTS.filter((e) => e.days.some((d) => !today || d >= today)),
    [today],
  );

  /** Venues with something still to come, busiest first. */
  const venues = useMemo(
    () =>
      VENUES.map((venue) => ({
        venue,
        count: venue.events.filter((e) => e.days.some((d) => !today || d >= today)).length,
      }))
        .filter((v) => v.count > 0)
        .sort((a, b) => b.count - a.count || a.venue.name.localeCompare(b.venue.name)),
    [today],
  );

  const counts = useMemo(() => {
    const c = {} as Record<Category, number>;
    for (const cat of CATEGORIES) c[cat] = 0;
    for (const e of upcoming) c[categoryOf(e.kind)] += 1;
    return c;
  }, [upcoming]);

  const filtersRef = useRef<HTMLDivElement>(null);
  const reveal = useRevealOnScrollUp(filtersRef);

  // Rendered twice: in place under the header, and on the bar that slides in on scroll-up.
  const filters = (
    <>
      <SearchButton className="mr-2 shrink-0" />
      {(mineCount > 0 || mineOnly) && (
        <button
          onClick={() => setMineOnly((v) => !v)}
          aria-pressed={mineOnly}
          className={`flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-sm font-medium ring-1 ring-inset transition ${
            mineOnly
              ? "bg-rose-400/10 text-rose-200 ring-rose-400/30"
              : "bg-transparent text-neutral-400 ring-white/10 hover:text-white"
          }`}
        >
          <svg viewBox="0 0 20 20" fill="currentColor" className={`h-4 w-4 ${mineOnly ? "" : "text-rose-400"}`} aria-hidden="true">
            <path d="M10 16.5s-6.5-3.9-6.5-8.6A3.6 3.6 0 0 1 10 5.6a3.6 3.6 0 0 1 6.5 2.3c0 4.7-6.5 8.6-6.5 8.6Z" />
          </svg>
          {t("yours")}
          <span className="text-neutral-500">{mineCount}</span>
        </button>
      )}
      {CATEGORIES.map((c) => {
        const on = active.includes(c);
        return (
          <button
            key={c}
            onClick={() => toggle(c)}
            className={`flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-sm font-medium ring-1 ring-inset transition ${
              on
                ? CATEGORY_META[c].chip
                : "bg-transparent text-neutral-400 ring-white/10 hover:text-white"
            }`}
          >
            <Icon cat={c} className={`h-5 w-5 ${on ? "" : CATEGORY_META[c].text}`} />
            {CATEGORY_LABEL[lang][c]}
            <span className="text-neutral-500">{counts[c]}</span>
          </button>
        );
      })}
    </>
  );

  return (
    <main className="relative min-h-screen overflow-hidden bg-neutral-950 px-4 py-10 text-neutral-200 sm:px-8 sm:py-14">
      {/* An empty auditorium behind the header: its black upper half carries the text, the red rows
          sink into the page under the filters. Photo: Unsplash evlkOfkQ5rE. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[30rem] sm:h-[38rem]">
        <Image src="/stalls.jpg" alt="" fill priority sizes="100vw" className="object-cover object-center opacity-60" />
        <div className="absolute inset-0 bg-gradient-to-b from-neutral-950 via-neutral-950/30 to-neutral-950" />
      </div>
      <div className="relative mx-auto max-w-[110rem]">
        <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
          <div>
            <h1 className="logo-3d font-[family-name:var(--font-marquee)] text-5xl font-semibold tracking-tight sm:text-6xl">Matine</h1>
            <p className="mt-2 max-w-xl text-[15px] text-neutral-400">
              {t("tagline", { city: META.city })}
            </p>
          </div>

          {/* Counts live in the header's dead right-hand space instead of another paragraph */}
          <div className="sm:text-right">
          {/* Number first, label under it; dt stays first in the markup for screen readers */}
          <dl className="flex items-start gap-6 text-neutral-400 sm:justify-end">
            <div className="flex flex-col-reverse">
              <dt className="text-xs uppercase tracking-wider text-neutral-500">{t("events")}</dt>
              <dd className="text-2xl font-semibold text-white">{upcoming.length}</dd>
            </div>
            <div className="flex flex-col-reverse">
              <dt className="text-xs uppercase tracking-wider text-neutral-500">{t("venueCount")}</dt>
              <dd className="text-2xl font-semibold text-white">{venues.length}</dd>
            </div>
            {META.lastUpdated && (
              <div className="flex flex-col-reverse">
                <dt className="text-xs uppercase tracking-wider text-neutral-500">{t("updated")}</dt>
                <dd className="text-2xl font-semibold text-neutral-400">
                  {fmt(META.lastUpdated, { day: "numeric", month: "short" }, lang)}
                </dd>
              </div>
            )}
          </dl>
          </div>
        </header>

        {META.excluded.length > 0 && (
          <p className="mt-4 max-w-3xl text-sm text-neutral-500">
            {t("excludes", { list: META.excluded.join(", ") })}
          </p>
        )}

        <div ref={filtersRef} className="mt-8 flex flex-wrap items-center gap-2">
          {filters}
        </div>

        {/* The same filters on a bar that slides down when you scroll back up past them */}
        <div
          inert={!reveal}
          className={`fixed inset-x-0 top-0 z-30 border-b border-white/10 bg-neutral-950/85 backdrop-blur-md transition-transform duration-300 ${
            reveal ? "translate-y-0" : "-translate-y-full"
          }`}
        >
          <div className="flex items-center justify-start gap-4 px-4 py-2.5 sm:px-8">
            <button
              onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
              className="hidden shrink-0 text-left font-[family-name:var(--font-marquee)] text-2xl text-[#f5f1ea] [text-shadow:none] sm:block"
            >
              Matine
            </button>
            <div className="-my-1 flex min-w-0 flex-1 items-center gap-2 overflow-x-auto py-1 [scrollbar-width:none]">
              {filters}
            </div>
          </div>
        </div>

        <div className="mt-6 space-y-9">
          {days.map((d) => {
            const list = byDay.get(d) ?? [];
            if (list.length === 0) return null;
            return (
              <DayRow key={d} iso={d} list={list} />
            );
          })}
        </div>

        {venues.length > 0 && (
          <section className="mt-14">
            <h2 className="text-2xl font-semibold tracking-tight text-white">{t("venues")}</h2>
            <p className="mt-1 text-[15px] text-neutral-500">{t("venuesBlurb")}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {venues.map(({ venue, count }) => (
                <Link
                  key={venue.slug}
                  href={`/venue/${venue.slug}`}
                  className="flex items-baseline gap-2 rounded-full border border-white/10 bg-white/[0.03] px-4 py-2 text-sm text-neutral-300 transition hover:border-white/25 hover:bg-white/[0.07] hover:text-white"
                >
                  {venue.name}
                  <span className="text-xs text-neutral-500">{count}</span>
                </Link>
              ))}
            </div>
          </section>
        )}

        {CINEMAS.length > 0 && (
          <section className="mt-14">
            <h2 className="text-2xl font-semibold tracking-tight text-white">{t("cinemaOptions")}</h2>
            <p className="mt-1 text-[15px] text-neutral-500">{t("cinemaBlurb")}</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {CINEMAS.map((c) => (
                <a
                  key={c.name}
                  href={c.url}
                  target="_blank"
                  rel="noreferrer"
                  className="group rounded-xl border border-white/10 bg-white/[0.03] p-4 transition hover:border-white/25 hover:bg-white/[0.06]"
                >
                  <h3 className="text-lg font-semibold text-white group-hover:underline group-hover:underline-offset-4">
                    {c.name}
                  </h3>
                  <p className="mt-2 text-[15px] text-neutral-400">{c.films}</p>
                </a>
              ))}
            </div>
          </section>
        )}

        <footer className="mt-14 grid gap-4 border-t border-white/10 pt-6 text-sm leading-relaxed text-neutral-600 sm:grid-cols-2">
          <p>{t("linksNote")}</p>
          {/* Written by the scraper, in English */}
          {META.researchNote && lang === "en" && <p>{META.researchNote}</p>}

          {SOURCES.length > 0 && (
            <div className="sm:col-span-2">
              <h2 className="text-xs font-medium uppercase tracking-widest text-neutral-500">
                {t("sources")}
              </h2>
              <p className="mt-1">
                {[...new Set(SOURCES.map((s) => s.provider))].join(", ")} ·{" "}
                {t("inventories", { n: SOURCES.length })}
                {SOURCES[0]?.checkedAt && (
                  <> · {t("checked", { date: fmt(SOURCES[0].checkedAt, { day: "numeric", month: "short" }, lang) })}</>
                )}
              </p>
              <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
                {SOURCES.map((s, i) => (
                  <li key={`${s.venue}-${i}`}>
                    {s.url ? (
                      <a
                        href={s.url}
                        target="_blank"
                        rel="noreferrer"
                        className="underline underline-offset-4 transition hover:text-neutral-300"
                      >
                        {s.venue ?? s.provider}
                      </a>
                    ) : (
                      (s.venue ?? s.provider)
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <KafagozFooter className="mt-8 sm:col-span-2" />
        </footer>
      </div>
    </main>
  );
}
