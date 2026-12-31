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
- **Unlimited** is endless practice and never serves today's Daily puzzle; **Bonus** and **Archive** days never change streaks. Unlimited Frame Guess uses a full-title shuffled deck with no repeat until the eligible pool is used, rotating the first scene between cycles. New scenes unlock after 2, 4 and 6 wrong guesses where available (2–4 scenes per title). Daily still unlocks its original Frame 2 after 5 misses. The current Unlimited Frame round and deck persist on refresh in the same tab.
- **Archive:** every past day since Day #1 (2026-12-24) at `/archive`, each game deep-linkable (`/daily/frame`, `/unlimited/boxoffice`, `/bonus/emoji`, `/archive/2026-12-27/trivia`).
- **Accounts** are username + password only (no email — forgotten passwords cannot be reset) and sync streaks across devices.
- **Brag Box** sits below the games, collapsed and spoiler-hidden by default; posting a brag always shows a preview/confirmation first.
- **Server validation:** every round carries a server-sealed state token; attempt/mistake/score state is never trusted from the client. Invalid indexes, off-day questions, duplicates, and finished-round reuse are rejected.
- **Image curation:** Frame 1 frames are audited for title-character giveaways and brightness (dark frames are served brightness-lifted; Frame 2 is side-cropped/softened in play). Flags live on `content_movies` and show in Admin.

## Content
- 739 pre-generated days (2026-12-24 → 2028-12-31), 57 movies/shows, 99 characters (48 in the Blurry pool + 51 guess-only with aliases like Wanda/Tony/Rhodey/Bucky/Kang), 127 trivia, 60 quotes, 24 Connections boards, 24 timelines, 41 Box Office films with curated worldwide grosses. Unlimited Scene Guess adds 51 vetted, linked scene stills across 26 titles, with source-page provenance in migration 0007.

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
- Deploy the Worker with all `dist/` static assets. The Worker fallback uses committed `release/` assets; after `npm run build` copy `dist/` into `release/`, and keep the build marker in `index.html` and `worker/index.ts` in sync. The additive `0007_unlimited_frame_scenes.sql` migration adds the new frame clues without editing Daily content or schedule.
- Preserve existing bindings/routes exactly (`wrangler.jsonc`: `DB` D1, `ASSETS` static assets).

## Live Gauntlet Mode

Open `/gauntlet` from the Live navigation tab. The site-wide invite shows actual queued players. Joining is opt-in; up to five distinct signed-in accounts or browser guest sessions play. Matchmaking lasts up to 20 seconds, then fills open seats with AI challengers of differing skill. Bots lock answers at realistic varying times, and the lobby discloses AI fill.

Ten questions use the same content_trivia pool and 3 easy / 3 medium / 3 hard / 1 deep mix. Adjacent UTC Daily dates are excluded. Answers are shuffled, single-choice, server-locked, and count for one point. A 14-second answer deadline or all players locking begins a synchronized two-second countdown, then a five-second reveal. After the match, players can review all ten answers and explanations. Room feed supports preset reactions without giving away answers. Standings are match-only and ties share rank. Daily progress/streaks are unaffected.

Before releasing, apply `migrations/0005_live_gauntlet.sql` to the target D1 database. It adds one isolated arena-state row; compare-and-swap updates protect matchmaking and answer locking. Completed matches expire after five minutes; inactive queue seats expire and there are at most 16 rooms. The original puzzle tables and bindings are unchanged. Run `npm test` for concurrent matchmaking, scoring, deadline, fallback, request isolation and existing puzzle checks.

## Incursion

Run `npm ci`, `npm run build`, then `npm run dev:local`. Visit
`http://localhost:8787/incursion`. Use Invite to join from another browser
profile. Tabs in the same profile share a vote. The first agent hosts and
locks each result. Tied votes stay open. Finish above 50% to win.

For production, apply `migrations/0006_incursion.sql` to D1 and deploy
the Worker together with the built dist assets. Rooms expire after two hours and are purged on new room creation. Anyone with the link can join and read the room chat. If the host disconnects, an active agent can take over. Creation, membership and chat rate are bounded; no Daily streaks are changed. Incursion frame questions also draw from the expanded clean scene pool.

### Unlimited Frame quality pass

Audit on December 30, 2026 decoded 154 of 165 distinct configured scene variants
(successful HTTP alone is not a quality check). Eleven requests failed or timed
out, and four successfully decoded scenes were especially dark. The failed and
dark URLs are quarantined from newly generated Unlimited/Incursion clues only.
Migration 0008 adds 29 manually inspected, brighter and distinct movie/show
scene stills from eight titles, preserving the full eligible title pool and
the two-miss unlock mechanic. Previously sealed rounds can still finish;
scheduled Daily frame/bonus rules and player history are unchanged.

The Unlimited browser now samples decoded pixels, rejects transparent,
uniform or near-black images, displays a loading state, times out stalled
clues and offers no-penalty retry/skip. A user-controlled brightness button
helps with intentionally dark but valid scene stills. Run `npm test` and the
multi-viewport regression `scripts/test-frame-browser.cjs`.

### Incursion V2 — Collision Protocol (review)

The four-team mode is the default at `/incursion` (with `/incursion/v2` as an alias); the original cooperative mode remains at `/incursion/legacy`. Previously issued legacy room URLs are automatically routed to the cooperative mode. Rooms use the existing bounded Incursion
table with a distinct **v2r-** identifier and token namespace (isolated from the previous preview), so no migration or
changes to legacy rooms are required.

- Four Earths, up to four real agents per team. Invite-only by default; hosts
  can open matchmaking when desired. Public ready-up starts a three-second real-player search, then progressively fills empty Earths with AI challengers and launches once all human players are ready. A real invitee can claim a provisional seat before launch. Private rooms wait for friends indefinitely within the existing room TTL. Practice is a separate, explicitly labelled simulation and cannot appear in public matchmaking.
- The same ten question types as the existing game are shuffled. Each agent
  has one immutable answer; missed votes count against team accuracy.
  Wrong-answer percentages move worlds toward convergence. Server-side
  first-contact geometry determines the destroyed pair; sudden death uses
  the next higher team accuracy, with ties continuing. A synchronized 3.6-second sudden-death notification announces the final two Earths before the next question or answer timer starts.
- Server-authoritative deadlines, atomic version checks, reconnectable
  sessions, capped room creation and bounded chat. No answer keys or opposing
  answers are exposed before a synchronized reveal.
- Run `npm test`, `npm run typecheck:worker`, `npm run build`.
  Optional multi-client browser regression: `node scripts/test-incursion-v2-browser.mjs`
  with Chromium and Playwright available (set CHROMIUM_EXECUTABLE and
  PLAYWRIGHT_PATH as needed).

Original visual review URL (unchanged): https://cc1dc567-marvel-fan-games.stuff4rad.workers.dev/incursion/v2

Current matchmaking review: https://42e57705-marvel-fan-games.stuff4rad.workers.dev/incursion/v2

The queue has an animated search / assemble / launch bar, counts real humans
separately from occupied Earths, starts vacancy fill after three seconds, and
launches automatically when all human players are ready and four Earths are
occupied. AI responses are staggered and vary in accuracy; no AI is inserted
into a private room. The previous review URL remains frozen.

Production release approved December 30, 2026. The live navigation enters
Collision Protocol at /incursion. The original cooperative game is accessible
from the lobby and at /incursion/legacy; existing legacy invite IDs redirect
into that view. The final-two transition waits on a shared, answer-free
3.6-second announcement before opening the sudden-death question. New
production rooms use v2r- IDs so archived preview clients cannot mutate the
new match protocol. No new D1 schema or data migration is required.
