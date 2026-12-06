"use client";

import { useCallback } from "react";
import { showOf, venueSlug, type Ev } from "@/app/data";
import { boughtKey, likeKey, useMarks } from "./marks";
import { useIsOwner } from "./sync";

/**
 * Whether a listing counts as booked for whoever is looking: they marked it bought (that day, at that
 * venue), or it's one of the owner's tickets the daily job found in email and calendar. Without a
 * day, any of the listing's days.
 */
export function useBooked() {
  const marks = useMarks();
  const owner = useIsOwner();
  return useCallback(
    (e: Ev, day?: string) => {
      if (owner && e.owned) return true;
      const show = showOf(e)?.slug;
      if (!show) return false;
      const venue = venueSlug(e.venue ?? "");
      return (day ? [day] : e.days).some((d) => marks[boughtKey(show, d, venue)] === "bought");
    },
    [marks, owner],
  );
}

/** Whether a show is liked. */
export function useLiked() {
  const marks = useMarks();
  return useCallback((slug: string) => marks[likeKey(slug)] === "like", [marks]);
}
