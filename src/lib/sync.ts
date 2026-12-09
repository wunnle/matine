"use client";

import type { Auth, User } from "firebase/auth";
import type { Firestore } from "firebase/firestore/lite";
import { useSyncExternalStore } from "react";
import { marksOwner, mergeMarks, onMarkChange, replaceMarks, setMarksOwner, type Mark, type Stamped } from "./marks";
import { friendsFor, setFriends, type Friend } from "./friends";
import { setTickets, ticketsFor, type Ticket } from "./tickets";

// Signing in with Google mirrors your marks to Firestore (users/{uid}/marks/{key}; rules in
// firestore.rules), so likes and tickets follow you between phone and laptop. The device stays the
// source of truth: marks work offline and signed out, and sync whenever there's a user and a
// connection, newest change per key winning. Ported from spiel (Google only, no friends).

// The web app's config (Firebase console → Project settings → Your apps). Public by design: it ships
// in every page, and the rules are what guard the data.
const CONFIG = {
  apiKey: "AIzaSyAWwCUoKu187pyBhOL3OY6Znj81eyDQifY",
  authDomain: "matine-6b3c8.firebaseapp.com",
  projectId: "matine-6b3c8",
  appId: "1:18854280465:web:91d2f0dd699bc75181a0b0",
};

type Doc = { mark: Mark | null; at: number };

export type SyncState = {
  /** false until a stored sign-in (if any) has been read. */
  ready: boolean;
  user?: { uid: string; email?: string; name?: string; avatar?: string };
  status: "idle" | "syncing" | "synced" | "error";
  /** A sign-in is being confirmed: shown as "signing in" rather than signed out. */
  checking?: boolean;
};

let state: SyncState = { ready: false, status: "idle" };
const listeners = new Set<() => void>();
function set(next: Partial<SyncState>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}
const SERVER_STATE: SyncState = { ready: false, status: "idle" };

export function useSync() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => SERVER_STATE,
  );
}

// Firebase loads only in the browser, on first use. Firestore Lite: plain reads and writes, a
// fraction of the full SDK; localStorage already covers offline.
type Services = { auth: Auth; db: Firestore };
let services: Promise<Services> | undefined;
function firebase() {
  services ??= Promise.all([import("firebase/app"), import("firebase/auth"), import("firebase/firestore/lite")]).then(
    ([{ initializeApp }, { getAuth }, { getFirestore }]) => {
      // On the live site sign-in runs through /__/auth/ on this domain (next.config.ts proxies it),
      // so Google shows matine.kafagoz.com and Safari doesn't block a cross-site popup.
      const local = ["localhost", "127.0.0.1"].includes(location.hostname) || location.hostname.endsWith(".ts.net");
      const app = initializeApp({ ...CONFIG, authDomain: local ? CONFIG.authDomain : location.host });
      return { auth: getAuth(app), db: getFirestore(app) };
    },
  );
  return services;
}

let user: User | null = null;

// Keys hold ":" and slugs; encoded anyway so a stray "/" can't make a nested path.
const docId = (id: string) => encodeURIComponent(id);

// A failed write leaves something unsent: retry on a backoff, and on the next write, a return to the
// tab or the connection coming back. A full sync pushes whatever the device has newer.
let unsent = false;
let attempts = 0;
let retry: ReturnType<typeof setTimeout> | undefined;
function failed() {
  unsent = true;
  set({ status: "error" });
  clearTimeout(retry);
  retry = setTimeout(() => void syncAll(), Math.min(120_000, 5_000 * 2 ** attempts++));
}

let running: Promise<void> | undefined;
function syncAll() {
  running ??= fullSync().finally(() => (running = undefined));
  return running;
}

/** Pulls everything, keeps the newest side of each key, pushes back what the device had newer. */
async function fullSync() {
  if (!user || !navigator.onLine) return;
  const uid = user.uid;
  set({ status: "syncing" });
  try {
    const { db } = await firebase();
    const { collection, getDocs, writeBatch, doc } = await import("firebase/firestore/lite");
    const snap = await getDocs(collection(db, "users", uid, "marks"));
    const remote: Record<string, Stamped> = {};
    snap.forEach((d) => {
      const { mark, at } = d.data() as Doc;
      remote[decodeURIComponent(d.id)] = { mark, at };
    });
    // A different account than the one these marks last synced with (a shared device): take that
    // account's marks rather than merging the last person's into it.
    const owner = marksOwner();
    if (owner && owner !== uid) replaceMarks(remote);
    setMarksOwner(uid);
    const newer = mergeMarks(remote);
    for (let i = 0; i < newer.length; i += 500) {
      const batch = writeBatch(db);
      for (const [id, e] of newer.slice(i, i + 500))
        batch.set(doc(db, "users", uid, "marks", docId(id)), { mark: e.mark, at: e.at } satisfies Doc);
      await batch.commit();
    }
    unsent = false;
    attempts = 0;
    clearTimeout(retry);
    set({ status: "synced" });
  } catch {
    failed();
  }
}

/**
 * Your private tickets (lib/tickets.ts): one doc only you can read, written by the daily job. Most
 * people have none, which reads as a missing doc.
 */
async function fetchTickets(uid: string) {
  ticketsFor(uid);
  try {
    const { db } = await firebase();
    const { doc, getDoc } = await import("firebase/firestore/lite");
    const snap = await getDoc(doc(db, "users", uid, "private", "tickets"));
    if (user?.uid !== uid) return;
    const tickets = snap.exists() ? (snap.data().tickets as Ticket[] | undefined) : undefined;
    setTickets(tickets?.length ? { uid, tickets } : undefined);
  } catch {
    // Offline or refused: keep this device's copy until the next sign-in or visit.
  }
}

/** Your friends' likes (lib/friends.ts), the same way: one private doc, missing for most people. */
async function fetchFriends(uid: string) {
  friendsFor(uid);
  try {
    const { db } = await firebase();
    const { doc, getDoc } = await import("firebase/firestore/lite");
    const snap = await getDoc(doc(db, "users", uid, "private", "friends"));
    if (user?.uid !== uid) return;
    const friends = snap.exists() ? (snap.data().friends as Friend[] | undefined) : undefined;
    setFriends(friends?.length ? { uid, friends } : undefined);
  } catch {
    // Offline or refused: keep this device's copy.
  }
}

async function pushOne(id: string, entry: Stamped) {
  if (!user || !navigator.onLine) return;
  try {
    const { db } = await firebase();
    const { doc, setDoc } = await import("firebase/firestore/lite");
    await setDoc(doc(db, "users", user.uid, "marks", docId(id)), { mark: entry.mark, at: entry.at } satisfies Doc);
    if (unsent) void syncAll();
    else set({ status: "synced" });
  } catch {
    failed();
  }
}

// Whether this browser has a sign-in to restore. Firebase (~130 KB) loads on arrival only then;
// everyone else gets it when they tap "Sign in".
const SIGNED_IN_KEY = "matine:signed-in";
function setSignedInHint(on: boolean) {
  try {
    localStorage.setItem(SIGNED_IN_KEY, on ? "1" : "0");
  } catch {
    // Storage blocked: Firebase just loads on every visit.
  }
}
function maybeSignedIn() {
  try {
    return localStorage.getItem(SIGNED_IN_KEY) === "1";
  } catch {
    return true;
  }
}

let started = false;
/** Wires everything up once per page load. */
export function startSync() {
  if (started) return;
  started = true;
  onMarkChange(pushOne);
  window.addEventListener("online", () => void syncAll());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && unsent) void syncAll();
  });
  if (maybeSignedIn()) {
    set({ checking: true });
    connect();
  } else set({ ready: true });
}

const shown = (u: User | null): SyncState["user"] =>
  u ? { uid: u.uid, email: u.email ?? undefined, name: u.displayName || undefined, avatar: u.photoURL ?? undefined } : undefined;

let connected = false;
let signingIn = false;
function connect() {
  if (connected) return;
  connected = true;
  void firebase().then(async ({ auth }) => {
    const { onAuthStateChanged, getRedirectResult } = await import("firebase/auth");
    // Finishes a redirect sign-in (the fallback when a popup was blocked).
    getRedirectResult(auth).catch(() => {});
    onAuthStateChanged(auth, (u) => {
      const signedIn = !user && u;
      user = u;
      setSignedInHint(!!u || signingIn);
      set({ ready: true, user: shown(u), status: u ? state.status : "idle", checking: !u && signingIn });
      if (signedIn) {
        void syncAll();
        void fetchTickets(u.uid);
        void fetchFriends(u.uid);
      }
      if (!u) {
        setTickets(undefined);
        setFriends(undefined);
      }
    });
  });
}

export async function signIn() {
  signingIn = true;
  set({ checking: true });
  setSignedInHint(true);
  connect();
  const { auth } = await firebase();
  const { GoogleAuthProvider, signInWithPopup, signInWithRedirect } = await import("firebase/auth");
  const provider = new GoogleAuthProvider();
  try {
    await signInWithPopup(auth, provider);
  } catch (err) {
    // Popup blocked (some in-app browsers): go the long way round.
    if ((err as { code?: string }).code === "auth/popup-blocked") await signInWithRedirect(auth, provider);
  } finally {
    signingIn = false;
    set({ checking: false });
    setSignedInHint(!!user);
  }
}

/** Signs out; marks stay on this device. */
export async function signOut() {
  const { auth } = await firebase();
  const { signOut: out } = await import("firebase/auth");
  await out(auth);
}

/**
 * Deletes every synced mark, then the sign-in itself. Marks on this device stay. Firebase wants a
 * recent sign-in before deleting a user, so this may open Google's popup once more.
 */
export async function deleteAccount() {
  if (!user) throw new Error("Sign in first.");
  const me = user;
  const { db } = await firebase();
  const { collection, getDocs, writeBatch } = await import("firebase/firestore/lite");
  const marks = await getDocs(collection(db, "users", me.uid, "marks"));
  for (let i = 0; i < marks.docs.length; i += 500) {
    const batch = writeBatch(db);
    for (const d of marks.docs.slice(i, i + 500)) batch.delete(d.ref);
    await batch.commit();
  }
  const { deleteUser, reauthenticateWithPopup, GoogleAuthProvider } = await import("firebase/auth");
  try {
    await deleteUser(me);
  } catch (err) {
    if ((err as { code?: string }).code !== "auth/requires-recent-login") throw err;
    await reauthenticateWithPopup(me, new GoogleAuthProvider());
    await deleteUser(me);
  }
  setMarksOwner(undefined);
  setTickets(undefined);
  setFriends(undefined);
}
