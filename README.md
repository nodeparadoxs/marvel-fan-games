# Assemble Daily — Marvel Fan Games Arcade

A polished, mobile-friendly daily Marvel fan games web app built with **React + TypeScript + Vite** on **Cloudflare Workers + Static Assets + D1**.

## 7 Daily Games (plus Unlimited Mode)
1. **Frame Guess (Main Game)** — Obscure Marvel movie or Disney+ show frame with searchable autocomplete (e.g., typing `capta` filters to Captain America & Captain Marvel titles). After **5 wrong tries**, a **2nd frame** from the same title unlocks! (7 guesses total)
2. **Blurry Hero** — Heavily blurred Marvel character/cast image that gets progressively sharper with each wrong guess. Unlimited guesses; an optional Give Up link appears after 6 wrong guesses.
3. **Zoomed Hero** — Tightly zoomed-in character/cast image that zooms out with each wrong guess (6 tries).
4. **MCU Trivia (10)** — Exactly **3 Easy, 3 Medium, 3 Hard, 1 Deep Knowledge** questions every day with tier badges & explanations.
5. **Finish the Quote (5)** — Complete 5 iconic Marvel quotes per day with source & character reveals.
6. **Assemble 4×4 (Connections)** — Group 16 Marvel tiles into 4 hidden categories (Yellow, Green, Blue, Purple) with 4 mistakes allowed and "One Away!" detection.
7. **Sacred Timeline** — Arrange 5 MCU events/movies in exact chronological order with green lock-in feedback across 4 attempts.

## Key Features
- **2+ Years Pre-Generated Daily Rotation** — 739 deterministic days (`2026-12-24` through `2028-12-31`) with zero back-to-back repeats and exact 3/3/3/1 trivia distribution every day.
- **Unlimited Tab** — Endless randomized rounds of all 7 games without affecting daily streaks.
- **Built-In Streaks** — Per-game and overall daily streaks (current & best), saved in `localStorage` for guests and synced to D1 when signed in.
- **Top Brag Chatbox** — Live shared chatbox at the top of the site with a one-tap **Brag Score** button summarizing Frame Guess attempts plus all 6 mini-games and streak.
- **Quick Sign-Up** — 1-step username + password registration (PBKDF2-SHA256 hashing + SHA-256 hashed D1 sessions).
- **Protected Admin Dashboard (`/admin`)** — First-time **Claim Admin** setup (no hardcoded passwords!), daily puzzle override editor for any date, full CRUD for movies/frames, characters, trivia, quotes, Assemble 4×4 boards, Sacred Timelines, chat moderation, and player stats.

## Local Development
```bash
npm install
npm run generate:data   # regenerates migrations/0002_seed_content.sql & 0003_seed_schedule.sql
npm run verify:images   # verifies all curated image URLs return HTTP 200
npm run build           # typechecks + builds frontend to dist/
npm run typecheck:worker
```
