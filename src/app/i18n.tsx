"use client";

/**
 * English and Turkish. The choice lives in localStorage; with none saved, a
 * browser set to Turkish gets Turkish. The pages are prerendered in English
 * (the server snapshot), and a Turkish visitor's page switches on hydration.
 */

import { useEffect, useSyncExternalStore } from "react";
import type { Category } from "./data";

export type Lang = "en" | "tr";

const KEY = "matine:lang";
const listeners = new Set<() => void>();

function read(): Lang {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "en" || saved === "tr") return saved;
  } catch {}
  return navigator.language?.toLowerCase().startsWith("tr") ? "tr" : "en";
}

export function setLang(lang: Lang) {
  try {
    localStorage.setItem(KEY, lang);
  } catch {}
  for (const l of listeners) l();
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};

export const useLang = () => useSyncExternalStore(subscribe, read, () => "en" as Lang);

const en = {
  tagline: "The next two months on {city}'s stages and screens.",
  nothingUpcoming: "Nothing upcoming",
  events: "Events",
  days: "Days",
  updated: "Updated",
  excludes: "Excludes {list}.",
  yours: "Yours",
  later: "Later: {day}",
  earlier: "Earlier: {day}",
  venues: "Venues",
  venuesBlurb: "The whole programme for one place, in date order.",
  cinemaOptions: "Cinema options",
  cinemaBlurb: "Exact sessions and prices must be selected live.",
  linksNote:
    "Only researched, event-specific, directly validated ticket links are listed. Generic marketplace search links are never substituted for a real listing.",
  sources: "Sources",
  inventories: "{n} venue inventories",
  checked: "checked {date}",
  today: "Today",
  tomorrow: "Tomorrow",
  like: "Like",
  liked: "Liked",
  share: "Share",
  linkCopied: "Link copied",
  copyLink: "Copy this link",
  close: "Close",
  yourTickets: "Your tickets",
  getTickets: "Get tickets",
  trailer: "Trailer",
  openPage: "Open page",
  director: "Director",
  cast: "Cast",
  more: "more",
  less: "less",
  nMore: "+{n} more",
  venueProgramme: "venue programme",
  booked: "Booked",
  seats: "Seats {s}",
  bought: "Bought",
  iBought: "I bought tickets",
  tickets: "Tickets",
  noTicketLink: "no ticket link",
  whereWhen: "Where & when",
  nDays: "{n} days",
  about: "About",
  youHaveTickets: "You have tickets",
  andMore: "{venue} and {n} more",
  votes: "{n} votes",
  search: "Search",
  searchEvents: "Search events",
  searchPlaceholder: "Films, plays, people, venues…",
  comingUp: "Coming up",
  toMove: "↑↓ to move",
  toOpen: "↵ to open",
  toClose: "esc to close",
  nVenues: "{n} venues",
  nUpcoming: "{n} upcoming",
  signIn: "Sign in",
  signingIn: "Signing in…",
  account: "Account",
  signedIn: "Signed in",
  syncError: "Couldn't sync just now. Retrying.",
  syncing: "Syncing…",
  syncBlurb: "Likes and tickets sync across your devices.",
  signOut: "Sign out",
  deleteBlurb: "Deletes your account and its synced likes and tickets. This device keeps its copy.",
  deleteFailed: "Couldn't delete the account. Try again.",
  delete: "Delete",
  cancel: "Cancel",
  deleteAccount: "Delete account",
  nothingHere: "Nothing upcoming here",
  sessionNote: "Session times listed; ticket price and seat availability not verified.",
  language: "Türkçe",
  hours: "{h}h",
  minutes: "{m}m",
  noMatch: "Nothing upcoming matches “{q}”.",
  listings: "Listings",
  venueCount: "Venues",
  checkedLabel: "Checked",
  inventoryFrom: "Inventory from",
  clear: "clear",
  allPast: "Everything listed here has already happened.",
  venueFooter: "Listings follow the shared {city} payload, so this page changes whenever that does.",
  madeBy: "made with ♥ by wunnle",
  viewOnGitHub: "view on GitHub",
};

type Key = keyof typeof en;

const tr: Record<Key, string> = {
  tagline: "{city} sahnelerinde ve perdelerinde önümüzdeki iki ay.",
  nothingUpcoming: "Yaklaşan etkinlik yok",
  events: "Etkinlik",
  days: "Gün",
  updated: "Güncelleme",
  excludes: "Hariç: {list}.",
  yours: "Seninkiler",
  later: "Sonraki: {day}",
  earlier: "Önceki: {day}",
  venues: "Mekânlar",
  venuesBlurb: "Bir mekânın tüm programı, tarih sırasıyla.",
  cinemaOptions: "Sinema seçenekleri",
  cinemaBlurb: "Seans ve fiyatlar satın alırken seçilir.",
  linksNote:
    "Yalnızca araştırılmış, etkinliğe özel ve doğrulanmış bilet bağlantıları listelenir. Gerçek bir ilan yerine genel arama bağlantısı konmaz.",
  sources: "Kaynaklar",
  inventories: "{n} mekân programı",
  checked: "{date} tarihinde kontrol edildi",
  today: "Bugün",
  tomorrow: "Yarın",
  like: "Beğen",
  liked: "Beğenildi",
  share: "Paylaş",
  linkCopied: "Bağlantı kopyalandı",
  copyLink: "Bu bağlantıyı kopyala",
  close: "Kapat",
  yourTickets: "Biletlerin",
  getTickets: "Bilet al",
  trailer: "Fragman",
  openPage: "Sayfayı aç",
  director: "Yönetmen",
  cast: "Oyuncular",
  more: "devamı",
  less: "daha az",
  nMore: "+{n} kişi daha",
  venueProgramme: "mekân programı",
  booked: "Biletin var",
  seats: "Koltuk {s}",
  bought: "Alındı",
  iBought: "Bilet aldım",
  tickets: "Bilet",
  noTicketLink: "bilet bağlantısı yok",
  whereWhen: "Nerede & ne zaman",
  nDays: "{n} gün",
  about: "Hakkında",
  youHaveTickets: "Biletin var",
  andMore: "{venue} ve {n} mekân daha",
  votes: "{n} oy",
  search: "Ara",
  searchEvents: "Etkinlik ara",
  searchPlaceholder: "Film, oyun, kişi, mekân…",
  comingUp: "Yaklaşanlar",
  toMove: "↑↓ gezin",
  toOpen: "↵ aç",
  toClose: "esc kapat",
  nVenues: "{n} mekân",
  nUpcoming: "{n} yaklaşan",
  signIn: "Giriş yap",
  signingIn: "Giriş yapılıyor…",
  account: "Hesap",
  signedIn: "Giriş yapıldı",
  syncError: "Şu an eşitlenemedi. Tekrar deneniyor.",
  syncing: "Eşitleniyor…",
  syncBlurb: "Beğeniler ve biletler cihazların arasında eşitlenir.",
  signOut: "Çıkış yap",
  deleteBlurb: "Hesabını, eşitlenen beğeni ve biletleriyle birlikte siler. Bu cihazdaki kopya kalır.",
  deleteFailed: "Hesap silinemedi. Tekrar dene.",
  delete: "Sil",
  cancel: "Vazgeç",
  deleteAccount: "Hesabı sil",
  nothingHere: "Burada yaklaşan etkinlik yok",
  sessionNote: "Seans saatleri listelendi; bilet fiyatı ve boş koltuk doğrulanmadı.",
  language: "English",
  hours: "{h} sa",
  minutes: "{m} dk",
  noMatch: "“{q}” ile eşleşen yaklaşan etkinlik yok.",
  listings: "Etkinlik",
  venueCount: "Mekan",
  checkedLabel: "Kontrol",
  inventoryFrom: "Program kaynağı:",
  clear: "temizle",
  allPast: "Burada listelenenlerin hepsi geçti.",
  venueFooter: "Liste {city} verisini izler; o değiştikçe bu sayfa da değişir.",
  madeBy: "wunnle tarafından ♥ ile yapıldı",
  viewOnGitHub: "GitHub'da gör",
};

const DICT: Record<Lang, Record<Key, string>> = { en, tr };

export type T = (key: Key, vars?: Record<string, string | number>) => string;

export const translate = (lang: Lang): T => (key, vars) =>
  DICT[lang][key].replace(/\{(\w+)\}/g, (_, v) => String(vars?.[v] ?? ""));

/** The language and its string lookup. Also keeps <html lang> in step. */
export function useT() {
  const lang = useLang();
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  return { lang, t: translate(lang) };
}

export const CATEGORY_LABEL: Record<Lang, Record<Category, string>> = {
  en: {
    stage: "Stage",
    screen: "Movies",
    music: "Music & festivals",
    comedy: "Stand-up",
    kids: "Kids",
    other: "Other",
  },
  tr: {
    stage: "Tiyatro",
    screen: "Filmler",
    music: "Müzik & festivaller",
    comedy: "Stand-up",
    kids: "Çocuk",
    other: "Diğer",
  },
};

/** The payload's `kind` values, for the chip on a title. Unknown kinds print as-is. */
const KIND_LABEL: Record<Lang, Record<string, string>> = {
  en: { theatre: "Theatre", film: "Film", kids: "Kids", "stand-up": "Stand-up", concert: "Concert", musical: "Musical", opera: "Opera", dance: "Dance", festival: "Festival", event: "Event" },
  tr: { theatre: "Tiyatro", film: "Film", kids: "Çocuk", "stand-up": "Stand-up", concert: "Konser", musical: "Müzikal", opera: "Opera", dance: "Dans", festival: "Festival", event: "Etkinlik" },
};

export const kindLabel = (kind: string, lang: Lang) => KIND_LABEL[lang][kind.toLowerCase()] ?? kind;

/** BCP 47 locale for dates and numbers. */
export const LOCALE: Record<Lang, string> = { en: "en-GB", tr: "tr-TR" };

/** The language toggle: shows the language you'd switch to. */
export function LangToggle({ className = "" }: { className?: string }) {
  const { lang, t } = useT();
  return (
    <button
      onClick={() => setLang(lang === "en" ? "tr" : "en")}
      lang={lang === "en" ? "tr" : "en"}
      className={`rounded-full px-3 py-1.5 text-xs font-medium text-neutral-400 ring-1 ring-inset ring-white/10 transition hover:bg-white/10 hover:text-white ${className}`}
    >
      {t("language")}
    </button>
  );
}
