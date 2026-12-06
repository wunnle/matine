"use client";

import { useSyncExternalStore } from "react";

/**
 * Two kinds of mark, each its own key so they never clash:
 * - `like:<show slug>` → "like": a show you want to see.
 * - `bought:<show slug>:<day>:<venue slug>` → "bought": tickets for that venue on that day.
 */
export type Mark = "like" | "bought";

export const likeKey = (show: string) => `like:${show}`;
export const boughtKey = (show: string, day: string, venue: string) => `bought:${show}:${day}:${venue}`;

/**
 * A mark and when it last changed. A cleared one stays as `null` with its time, so a device that
 * syncs later can tell "cleared since" from "never set": the newest change wins.
 */
export type Stamped = { mark: Mark | null; at: number };

const KEY = "matine:marks";

// Marks live in localStorage, so they work offline and signed out; lib/sync.ts mirrors them to
// Firestore when someone is signed in. This store keeps every component and tab in step.
const listeners = new Set<() => void>();
const changeHandlers = new Set<(id: string, entry: Stamped) => void>();

let cachedRaw: string | undefined;
let cachedMarks: { raw: string; marks: Record<string, Mark> } | undefined;
function changed() {
  cachedRaw = undefined;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  if (!listeners.size) window.addEventListener("storage", changed);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) window.removeEventListener("storage", changed);
  };
}

function readRaw() {
  try {
    return localStorage.getItem(KEY) ?? "{}";
  } catch {
    return "{}";
  }
}

const snapshot = () => (cachedRaw ??= readRaw());

function parse(raw: string): Record<string, Stamped> {
  try {
    const saved = JSON.parse(raw);
    return saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
  } catch {
    return {};
  }
}

function write(all: Record<string, Stamped>) {
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // Storage blocked (some private modes): nothing to save to.
  }
  changed();
}

/** Every mark with its time, cleared ones included: what sync compares. */
export const readStamped = () => parse(readRaw());

/** Current marks, { [key]: Mark }. Empty on the server and before hydration. */
export function useMarks() {
  return marksFor(useSyncExternalStore(subscribe, snapshot, () => "{}"));
}

/** The marks in a stored snapshot, parsed once per snapshot however many tiles ask. */
function marksFor(raw: string) {
  if (cachedMarks?.raw !== raw) {
    const marks: Record<string, Mark> = {};
    for (const [id, e] of Object.entries(parse(raw))) if (e.mark) marks[id] = e.mark;
    cachedMarks = { raw, marks };
  }
  return cachedMarks.marks;
}

/** Sets a mark; setting the one it already has clears it. */
export function toggleMark(id: string, mark: Mark) {
  const all = readStamped();
  const entry: Stamped = { mark: all[id]?.mark === mark ? null : mark, at: Date.now() };
  all[id] = entry;
  write(all);
  changeHandlers.forEach((h) => h(id, entry));
}

export function onMarkChange(handler: (id: string, entry: Stamped) => void) {
  changeHandlers.add(handler);
  return () => changeHandlers.delete(handler);
}

/**
 * Folds in marks from the account, keeping whichever side changed each key last. Returns the local
 * entries newer than what came in: the ones to send back.
 */
export function mergeMarks(remote: Record<string, Stamped>) {
  const all = readStamped();
  let dirty = false;
  for (const [id, r] of Object.entries(remote)) {
    if (!all[id] || r.at > all[id].at) {
      all[id] = r;
      dirty = true;
    }
  }
  if (dirty) write(all);
  return Object.entries(all).filter(([id, e]) => !remote[id] || e.at > remote[id].at);
}

/** Replaces this device's marks with an account's, when a different person signs in here. */
export function replaceMarks(remote: Record<string, Stamped>) {
  write({ ...remote });
}

// Which account this device's marks belong to (its uid), once it has synced.
const OWNER_KEY = "matine:marks-owner";
export function marksOwner() {
  try {
    return localStorage.getItem(OWNER_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}
export function setMarksOwner(uid: string | undefined) {
  try {
    if (uid) localStorage.setItem(OWNER_KEY, uid);
    else localStorage.removeItem(OWNER_KEY);
  } catch {
    // Storage blocked: every sign-in merges.
  }
}
