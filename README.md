# Arcade 616 — The Daily Gauntlet

Brand: **Arcade 616** (formerly Assemble Daily; 616 = the main Marvel universe). Daily mode: **The Daily Gauntlet**.

A mobile-first Marvel fan games arcade: **7 games · 10 minutes · new every day**,
built with **React + TypeScript + Vite** on **Cloudflare Workers + Static Assets + D1**.
Unofficial fan project; not affiliated with Marvel Studios or Disney.

## The Daily Gauntlet (plus Unlimited + Bonus)
1. **Frame Guess** — Name the movie/show from an obscure scene frame (locations/props, not the hero front-and-center). Hint after 3 wrong guesses; Frame 2 (a server side-crop clue, full frame revealed at the end) after 5. 7 guesses.
2. **Blurry Hero** — Name the hero through the blur. **Unlimited guesses** (par 6); team clue up front, hint after 2 misses, give-up after 6 misses. The portrait is served pre-blurred from the server — the clear image is only issued when the round ends.
3. **Box Office Duel** — 5 head-to-head films; tap the one that earned more worldwide, grosses reveal after each pick. Win 3+ duels. (Replaced Zoomed Hero.)
4. **MCU Trivia (10)** — 3 Easy, 3 Medium, 3 Hard, 1 Deep Knowledge; options shuffled per day; explanations name the correct answer. Score 6+ to win.
5. **Finish the Quote (5)** — Complete 5 iconic quotes. Score 3+ to win.
6. **Assemble 4×4** — Group 16 tiles into 4 hidden categories, 4 mistakes allowed, "One Away!" detection, group explanations on reveal.
7. **Sacred Timeline** — Sort 5 events earliest → latest (In-Universe Chronology or Release Order), 4 attempts with lock-in feedback.

**Bonus games** (no streak impact): Who Said It?, Emoji Plot, Cast the Hero.

## Rules that matter
- **Gauntlet day:** played once all 7 Daily games are finished; **won at 4+ game wins**. The overall day streak counts consecutive Gauntlet-win days. Per-game streaks count consecutive days winning that game.
- **Unlimited** is endless practice and never serves today's Daily puzzle; **Bonus** and **Archive** days never change streaks.
- **Archive:** every past day since Day #1 (2026-12-24) at `/archive`, each game deep-linkable (`/daily/frame`, `/unlimited/boxoffice`, `/bonus/emoji`, `/archive/2026-12-27/trivia`).
- **Accounts** are username + password only (no email — forgotten passwords cannot be reset) and sync streaks across devices.
- **Brag Box** sits below the games, collapsed and spoiler-hidden by default; posting a brag always shows a preview/confirmation first.
- **Server validation:** every round carries a server-sealed state token; attempt/mistake/score state is never trusted from the client. Invalid indexes, off-day questions, duplicates, and finished-round reuse are rejected.
- **Image curation:** Frame 1 frames are audited for title-character giveaways and brightness (dark frames are served brightness-lifted; Frame 2 is side-cropped/softened in play). Flags live on `content_movies` and show in Admin.

## Content
- 739 pre-generated days (2026-12-24 → 2028-12-31), 57 movies/shows, 99 characters (48 in the Blurry pool + 51 guess-only with aliases like Wanda/Tony/Rhodey/Bucky/Kang), 127 trivia, 60 quotes, 24 Connections boards, 24 timelines, 41 Box Office films with curated worldwide grosses.

## Local development
```bash
npm install
npm run build              # typecheck + build frontend to dist/
npm run typecheck:worker
npm run validate:content   # content/curation checks against migrations
npm test                   # unit + API integration tests (in-memory D1)
npm run dev:local          # serve Worker + dist/ at http://localhost:8787 (in-memory DB)
```

## Deploy notes
- Apply D1 migrations **before** deploying the matching Worker build
  (`migrations/0004_fix_pass.sql` adds aliases, blur-pool, frame curation, and image-variant columns that the Worker reads).
- The Worker serves the committed frontend from `release/` (see `serveReleasedFrontend` in
  `worker/index.ts`): after `npm run build`, copy `dist/` into `release/` and update the two
  hashed asset filenames in `worker/index.ts` before pushing/deploying.
- Preserve existing bindings/routes exactly (`wrangler.jsonc`: `DB` D1, `ASSETS` static assets).

### First administrator
For a fresh database, configure a randomly generated setup key of at least 32 characters as the Cloudflare Worker secret `ADMIN_SETUP_TOKEN` (never commit it). Open `/admin` and enter the key along with your new admin credentials. After setup, remove the key; existing administrators can sign in normally without it. The first-time endpoint intentionally stays disabled without the key. For local testing, use an isolated database and a local development secret.
