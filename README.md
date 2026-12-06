# Matine

What's on in Kadıköy: theatre, stand-up, music and cinema for the next two
months. Live at https://matine.kafagoz.com.

- `event-data.json` is the whole dataset. The page is static and rebuilt from it.
- `npm run scrape` (dry run) / `npm run scrape -- --write` refreshes it from
  Biletinial: the preferred Kadıköy venues, the independent cinemas and Paribu
  Art. Records the scraper doesn't cover (Biletix, owned tickets) are carried
  over from the previous payload.
- A daily Hermes job runs the scrape, reconciles owned tickets with email and
  calendar, commits and pushes; Vercel deploys `main`.

Moved from `bender-sandbox` (`/istanbul`) on 2026-12-06.
