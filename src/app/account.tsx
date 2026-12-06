"use client";

import { useEffect, useRef, useState } from "react";
import { deleteAccount, signIn, signOut, startSync, useSync } from "@/lib/sync";
import { useTickets } from "@/lib/tickets";
import { LangToggle, LOCALE, useT, type Lang } from "./i18n";

const shortDay = (iso: string, lang: Lang) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString(LOCALE[lang], { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

/**
 * Top-right corner: "Sign in with Google" when signed out, an avatar with a small menu when signed
 * in. Likes and bought marks work without it; signing in only syncs them across devices.
 */
export function Account() {
  const sync = useSync();
  const tickets = useTickets();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string>();
  const menu = useRef<HTMLDivElement>(null);
  const { lang, t } = useT();

  useEffect(() => startSync(), []);

  useEffect(() => {
    if (!open) return;
    const onDown = (ev: MouseEvent) => {
      if (!menu.current?.contains(ev.target as Node)) setOpen(false);
    };
    const onKey = (ev: KeyboardEvent) => ev.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // The language toggle sits beside the account button, so every page has it.
  const wrap = "absolute right-4 top-2 z-40 flex items-center gap-2 sm:right-8 sm:top-3";
  if (!sync.ready && !sync.checking)
    return (
      <div className={wrap}>
        <LangToggle />
      </div>
    );

  if (!sync.user) {
    return (
      <div className={wrap}>
        <LangToggle />
        <button
          onClick={() => void signIn()}
          disabled={sync.checking}
          className="inline-flex items-center gap-2 rounded-full bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-neutral-300 ring-1 ring-inset ring-white/10 transition hover:bg-white/10 hover:text-white disabled:opacity-60"
        >
          <GoogleIcon />
          {sync.checking ? t("signingIn") : t("signIn")}
        </button>
      </div>
    );
  }

  const u = sync.user;
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Istanbul" });
  const upcoming = tickets
    .filter((t) => t.day >= today)
    .sort((a, b) => a.day.localeCompare(b.day) || (a.time ?? "").localeCompare(b.time ?? ""));
  const initial = (u.name ?? u.email ?? "?")[0].toUpperCase();
  return (
    <div ref={menu} className={wrap}>
      <LangToggle />
      <button
        onClick={() => {
          setOpen((v) => !v);
          setConfirm(false);
          setError(undefined);
        }}
        aria-label={t("account")}
        aria-expanded={open}
        className="relative flex h-8 w-8 items-center justify-center overflow-hidden rounded-full bg-neutral-800 text-sm font-semibold text-white ring-1 ring-white/20 transition hover:ring-white/40"
      >
        {u.avatar ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={u.avatar} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
        ) : (
          initial
        )}
        {sync.status === "error" && (
          <span className="absolute right-0 top-0 h-2 w-2 rounded-full bg-amber-400 ring-2 ring-neutral-950" />
        )}
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-2 w-64 rounded-2xl border border-white/10 bg-neutral-900 p-2 text-sm shadow-2xl shadow-black/70 ist-fade">
          <div className="px-3 py-2">
            <p className="truncate font-medium text-white">{u.name ?? t("signedIn")}</p>
            {u.email && <p className="truncate text-xs text-neutral-500">{u.email}</p>}
            <p className="mt-1.5 text-xs text-neutral-500">
              {sync.status === "error"
                ? t("syncError")
                : sync.status === "syncing"
                  ? t("syncing")
                  : t("syncBlurb")}
            </p>
          </div>
          {upcoming.length > 0 && (
            <>
              <div className="my-1 h-px bg-white/10" />
              <div className="px-3 py-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">{t("yourTickets")}</p>
                <ul className="mt-1.5 max-h-56 space-y-2 overflow-y-auto">
                  {upcoming.map((tk) => (
                    <li key={`${tk.day}${tk.time}${tk.title}`} className="text-xs">
                      <p className="truncate font-medium text-white">
                        {tk.url ? (
                          <a href={tk.url} target="_blank" rel="noreferrer" className="hover:underline">
                            {tk.title}
                          </a>
                        ) : (
                          tk.title
                        )}
                      </p>
                      <p className="truncate text-neutral-500">
                        {[shortDay(tk.day, lang), tk.time, tk.venue, tk.seats && t("seats", { s: tk.seats })].filter(Boolean).join(" · ")}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            </>
          )}
          <div className="my-1 h-px bg-white/10" />
          <button
            onClick={() => {
              setOpen(false);
              void signOut();
            }}
            className="block w-full rounded-lg px-3 py-2 text-left text-neutral-300 transition hover:bg-white/5 hover:text-white"
          >
            {t("signOut")}
          </button>
          {confirm ? (
            <div className="rounded-lg bg-red-500/10 px-3 py-2">
              <p className="text-xs text-red-200">
                {t("deleteBlurb")}
              </p>
              <div className="mt-2 flex gap-2">
                <button
                  onClick={async () => {
                    try {
                      await deleteAccount();
                      setOpen(false);
                    } catch {
                      setError(t("deleteFailed"));
                    }
                  }}
                  className="rounded-full bg-red-500 px-3 py-1 text-xs font-semibold text-white hover:bg-red-400"
                >
                  {t("delete")}
                </button>
                <button
                  onClick={() => setConfirm(false)}
                  className="rounded-full px-3 py-1 text-xs text-neutral-300 hover:text-white"
                >
                  {t("cancel")}
                </button>
              </div>
              {error && <p className="mt-2 text-xs text-red-300">{error}</p>}
            </div>
          ) : (
            <button
              onClick={() => setConfirm(true)}
              className="block w-full rounded-lg px-3 py-2 text-left text-neutral-500 transition hover:bg-white/5 hover:text-red-300"
            >
              {t("deleteAccount")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 48 48" className="h-3.5 w-3.5" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5Z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7Z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44Z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5Z" />
    </svg>
  );
}
