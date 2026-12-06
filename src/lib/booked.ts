"use client";

import { useCallback } from "react";
import { showOf, venueSlug, type Ev } from "@/app/data";
import { boughtKey, likeKey, useMarks } from "./marks";
import { ticketMatches, useTickets } from "./tickets";

/**
 * Whether a listing counts as booked for whoever is looking: they marked it bought (that day, at that
 * venue), or one of their private tickets (lib/tickets.ts) is for it. Without a day, any of the
 * listing's days.
 */
export function useBooked() {
  const marks = useMarks();
  const tickets = useTickets();
  return useCallback(
    (e: Ev, day?: string) => {
      const days = day ? [day] : e.days;
      if (tickets.some((t) => days.some((d) => ticketMatches(t, e, d)))) return true;
      const show = showOf(e)?.slug;
      if (!show) return false;
      const venue = venueSlug(e.venue ?? "");
      return days.some((d) => marks[boughtKey(show, d, venue)] === "bought");
    },
    [marks, tickets],
  );
}

/** The private ticket for this listing on this day, if there is one. */
export function useTicketFor() {
  const tickets = useTickets();
  return useCallback((e: Ev, day: string) => tickets.find((t) => ticketMatches(t, e, day)), [tickets]);
}

/** Whether a show is liked. */
export function useLiked() {
  const marks = useMarks();
  return useCallback((slug: string) => marks[likeKey(slug)] === "like", [marks]);
}
