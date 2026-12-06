"use client";

import { useSyncExternalStore } from "react";
import { venueSlug, type Ev } from "@/app/data";

/**
 * Tickets the daily job found in your email and calendar. They never touch the repo or the page
 * bundle: scripts/push-tickets.mjs writes them to users/{uid}/private/tickets with an admin key,
 * the rules let only that user read the doc, and lib/sync.ts fetches it after sign-in. A copy is
 * kept on this device (cleared on sign-out) so they still show offline.
 */
export type Ticket = {
  title: string;
  venue: string;
  /** YYYY-MM-DD */
  day: string;
  time?: string;
  seats?: string;
  url?: string;
};

const KEY = "matine:tickets";
type Saved = { uid: string; tickets: Ticket[] };

let current: Saved | undefined;
let loaded = false;
const listeners = new Set<() => void>();
const EMPTY: Ticket[] = [];

function load() {
  if (loaded) return;
  loaded = true;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (saved && typeof saved.uid === "string" && Array.isArray(saved.tickets)) current = saved;
  } catch {
    // Nothing saved, or storage blocked.
  }
}

/** Called by lib/sync.ts with the signed-in user's tickets; undefined on sign-out. */
export function setTickets(next: Saved | undefined) {
  loaded = true;
  current = next;
  try {
    if (next) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
  } catch {
    // Storage blocked: they're just fetched again next visit.
  }
  listeners.forEach((l) => l());
}

/** The device copy belongs to this uid; anyone else's is dropped before it can show. */
export function ticketsFor(uid: string) {
  load();
  if (current && current.uid !== uid) setTickets(undefined);
}

export function useTickets() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => {
      load();
      return current?.tickets ?? EMPTY;
    },
    () => EMPTY,
  );
}

// Titles and venues arrive however the email or calendar spelled them, so compare slugs and allow
// one to extend the other ("Kadıköy Boa Sahnesi" vs "Boa Sahnesi Kadıköy" won't, "Boa Sahne" will).
const close = (a: string, b: string) => {
  const x = venueSlug(a);
  const y = venueSlug(b);
  return !!x && !!y && (x === y || x.startsWith(`${y}-`) || y.startsWith(`${x}-`));
};

/** Whether a ticket is for this listing on this day. */
export const ticketMatches = (t: Ticket, e: Ev, day: string) =>
  t.day === day &&
  e.days.includes(day) &&
  close(t.venue, e.venue ?? "") &&
  (close(t.title, e.title) || (!!e.sourceTitle && close(t.title, e.sourceTitle)));
