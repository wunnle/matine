# Matine

What's on in Kadıköy: theatre, stand-up, music and cinema for the next two
months. Live at https://matine.kafagoz.com.

- `event-data.json` is the whole dataset. The page is static and rebuilt from it.
- `npm run scrape` (dry run) / `npm run scrape -- --write` refreshes it from
  Biletinial: the preferred Kadıköy venues, the independent cinemas and Paribu
  Art. Records the scraper doesn't cover (Biletix) are carried over from the
  previous payload.
- A daily Hermes job runs the scrape, commits and pushes; Vercel deploys `main`.

## Likes and tickets

Anyone can like shows and mark tickets bought. Marks live in the browser and,
after Google sign-in, sync through Firestore (`src/lib/sync.ts`; rules in
`firestore.rules`, pasted into the Firebase console by hand).

Tickets found in the owner's email and calendar are **never** in this repo:
`event-data.json` is public and ships in the page bundle. The daily job writes
them to `~/.config/matine/tickets.json` on the Pi, and
`node scripts/push-tickets.mjs` pushes them with a service-account key
(`~/.config/matine/firebase-admin.json`) to `users/{uid}/private/tickets`,
which only that signed-in user can read.

Moved from `bender-sandbox` (`/istanbul`) on 2026-12-06.
