"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Friends' likes, for one viewer: scripts/push-friends.mjs copies them with an admin key into
 * users/{uid}/private/friends, which only that user can read, and lib/sync.ts fetches it after
 * sign-in. Nobody else's page ever sees them. A copy stays on this device (cleared on sign-out),
 * like lib/tickets.ts.
 */
export type Friend = { name: string; likes: string[] };

const KEY = "matine:friends";
type Saved = { uid: string; friends: Friend[] };

let current: Saved | undefined;
let loaded = false;
const listeners = new Set<() => void>();
const EMPTY: Friend[] = [];

function load() {
  if (loaded) return;
  loaded = true;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (saved && typeof saved.uid === "string" && Array.isArray(saved.friends)) current = saved;
  } catch {
    // Nothing saved, or storage blocked.
  }
}

/** Called by lib/sync.ts with the signed-in user's friends; undefined on sign-out. */
export function setFriends(next: Saved | undefined) {
  loaded = true;
  current = next;
  try {
    if (next) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
  } catch {
    // Storage blocked: fetched again next visit.
  }
  listeners.forEach((l) => l());
}

/** The device copy belongs to this uid; anyone else's is dropped before it can show. */
export function friendsFor(uid: string) {
  load();
  if (current && current.uid !== uid) setFriends(undefined);
}

export function useFriends() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => {
      load();
      return current?.friends ?? EMPTY;
    },
    () => EMPTY,
  );
}

/** Names of the friends who liked a show (empty for most shows, and for everyone but the owner). */
export function useFriendLikes() {
  const friends = useFriends();
  return useCallback(
    (slug: string) => friends.filter((f) => f.likes.includes(slug)).map((f) => f.name),
    [friends],
  );
}
