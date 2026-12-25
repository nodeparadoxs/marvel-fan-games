
import fs from 'node:fs/promises';

// Deterministic Mulberry32 PRNG
function mulberry32(seed) {
  let a = seed >>> 0;
  return function() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(arr, rng) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function sqlStr(v) {
  if (v === null || v === undefined) return 'NULL';
  return "'" + String(v).replaceAll("'", "''") + "'";
}

// Create a cycling deck that never repeats back-to-back across cycle boundaries
function makeDeck(items, seed) {
  const rng = mulberry32(seed);
  let bag = shuffle(items, rng);
  let idx = 0;
  let last = null;
  return {
    next(avoid = null) {
      for (let tries = 0; tries < 20; tries++) {
        if (idx >= bag.length) {
          bag = shuffle(items, rng);
          idx = 0;
          if (bag.length > 1 && last && bag[0].id === last.id) {
            [bag[0], bag[1]] = [bag[1], bag[0]];
          }
        }
        const cand = bag[idx++];
        if (!avoid || !avoid.has(cand.id)) {
          last = cand;
          return cand;
        }
      }
      const fallback = bag[0];
      last = fallback;
      return fallback;
    }
  };
}

const movies = JSON.parse(await fs.readFile('/workspace/marvel-fan-games/data-build/seed-movies.json', 'utf8'));
const chars = JSON.parse(await fs.readFile('/workspace/marvel-fan-games/data-build/seed-characters.json', 'utf8'));
const rawTrivia = JSON.parse(await fs.readFile('/workspace/marvel-fan-games/data-build/seed-trivia.json', 'utf8'));
const rawQuotes = JSON.parse(await fs.readFile('/workspace/marvel-fan-games/data-build/seed-quotes.json', 'utf8'));
const connections = JSON.parse(await fs.readFile('/workspace/marvel-fan-games/data-build/seed-connections.json', 'utf8'));
const timelines = JSON.parse(await fs.readFile('/workspace/marvel-fan-games/data-build/seed-timelines.json', 'utf8'));

// Deterministically shuffle options for trivia & quotes so correct answers are evenly spread
const optRng = mulberry32(20261224);
const trivia = rawTrivia.map((t) => {
  const correctText = t.options[t.correctIndex];
  const shuffledOpts = shuffle(t.options, optRng);
  return { ...t, options: shuffledOpts, correctIndex: shuffledOpts.indexOf(correctText) };
});
const quotes = rawQuotes.map((q) => {
  const correctText = q.options[q.correctIndex];
  const shuffledOpts = shuffle(q.options, optRng);
  return { ...q, options: shuffledOpts, correctIndex: shuffledOpts.indexOf(correctText) };
});

// Sanity check trivia distribution of answer indices
const ansDist = [0, 0, 0, 0];
for (const t of trivia) ansDist[t.correctIndex]++;
const qAnsDist = [0, 0, 0, 0];
for (const q of quotes) qAnsDist[q.correctIndex]++;

// Verify all Assemble 4x4 puzzles have exactly 4 groups of 4 unique items
for (const c of connections) {
  if (c.groups.length !== 4) throw new Error('Bad group count: ' + c.id);
  const items = new Set();
  for (const g of c.groups) {
    if (g.items.length !== 4) throw new Error('Bad item count: ' + c.id + ' ' + g.category);
    for (const it of g.items) {
      if (items.has(it.toLowerCase())) throw new Error('Duplicate item in ' + c.id + ': ' + it);
      items.add(it.toLowerCase());
    }
  }
}

// Verify all Sacred Timeline puzzles have exactly 5 events
for (const tl of timelines) {
  if (tl.events.length !== 5) throw new Error('Bad event count: ' + tl.id);
}

// Generate 2+ years of daily schedule: 2026-12-24 through 2028-12-31
const START = new Date('2026-12-24T00:00:00Z');
const END = new Date('2028-12-31T00:00:00Z');

const easyPool = trivia.filter(t => t.tier === 'easy');
const medPool = trivia.filter(t => t.tier === 'medium');
const hardPool = trivia.filter(t => t.tier === 'hard');
const deepPool = trivia.filter(t => t.tier === 'deep');

const movieDeck = makeDeck(movies, 1001);
const blurDeck = makeDeck(chars, 2002);
const zoomDeck = makeDeck(chars, 3003);
const easyDeck = makeDeck(easyPool, 4004);
const medDeck = makeDeck(medPool, 5005);
const hardDeck = makeDeck(hardPool, 6006);
const deepDeck = makeDeck(deepPool, 7007);
const quoteDeck = makeDeck(quotes, 8008);
const connDeck = makeDeck(connections, 9009);
const timeDeck = makeDeck(timelines, 10101);

const schedule = [];
let cur = new Date(START);
let dayNum = 1;
while (cur <= END) {
  const dateStr = cur.toISOString().slice(0, 10);
  const frameMovie = movieDeck.next();
  const blurChar = blurDeck.next();
  const zoomChar = zoomDeck.next(new Set([blurChar.id]));

  const usedTrivia = new Set();
  const e = [];
  for (let i = 0; i < 3; i++) { const x = easyDeck.next(usedTrivia); usedTrivia.add(x.id); e.push(x.id); }
  const m = [];
  for (let i = 0; i < 3; i++) { const x = medDeck.next(usedTrivia); usedTrivia.add(x.id); m.push(x.id); }
  const h = [];
  for (let i = 0; i < 3; i++) { const x = hardDeck.next(usedTrivia); usedTrivia.add(x.id); h.push(x.id); }
  const d = deepDeck.next(usedTrivia).id;

  const usedQuotes = new Set();
  const qs = [];
  for (let i = 0; i < 5; i++) { const x = quoteDeck.next(usedQuotes); usedQuotes.add(x.id); qs.push(x.id); }

  const conn = connDeck.next();
  const tl = timeDeck.next();

  schedule.push({
    puzzle_date: dateStr,
    day_number: dayNum++,
    frame_movie_id: frameMovie.id,
    blur_char_id: blurChar.id,
    zoom_char_id: zoomChar.id,
    trivia_ids: [...e, ...m, ...h, d],
    quote_ids: qs,
    connection_id: conn.id,
    timeline_id: tl.id,
  });

  cur.setUTCDate(cur.getUTCDate() + 1);
}

// Build SQL: content
const nowIso = '2026-12-24T00:00:00.000Z';
const contentLines = [];
for (const m of movies) {
  contentLines.push(`INSERT OR REPLACE INTO content_movies (id, title, year, media_type, phase, frame1_url, frame1_hint, frame2_url, frame2_hint, active) VALUES (${sqlStr(m.id)}, ${sqlStr(m.title)}, ${m.year}, ${sqlStr(m.mediaType)}, ${sqlStr(m.phase)}, ${sqlStr(m.frame1Url)}, ${sqlStr(m.frame1Hint)}, ${sqlStr(m.frame2Url)}, ${sqlStr(m.frame2Hint)}, 1);`);
}
for (const c of chars) {
  contentLines.push(`INSERT OR REPLACE INTO content_characters (id, name, actor, team, image_url, focal_x, focal_y, hint, active) VALUES (${sqlStr(c.id)}, ${sqlStr(c.name)}, ${sqlStr(c.actor)}, ${sqlStr(c.team)}, ${sqlStr(c.imageUrl)}, ${c.focalX}, ${c.focalY}, ${sqlStr(c.hint)}, 1);`);
}
for (const t of trivia) {
  contentLines.push(`INSERT OR REPLACE INTO content_trivia (id, tier, question, options_json, correct_index, explanation, franchise, active) VALUES (${sqlStr(t.id)}, ${sqlStr(t.tier)}, ${sqlStr(t.question)}, ${sqlStr(JSON.stringify(t.options))}, ${t.correctIndex}, ${sqlStr(t.explanation)}, ${sqlStr(t.franchise)}, 1);`);
}
for (const q of quotes) {
  contentLines.push(`INSERT OR REPLACE INTO content_quotes (id, prefix, missing_phrase, suffix, options_json, correct_index, character_name, source_title, year, active) VALUES (${sqlStr(q.id)}, ${sqlStr(q.prefix)}, ${sqlStr(q.missingPhrase)}, ${sqlStr(q.suffix)}, ${sqlStr(JSON.stringify(q.options))}, ${q.correctIndex}, ${sqlStr(q.characterName)}, ${sqlStr(q.sourceTitle)}, ${q.year}, 1);`);
}
for (const cn of connections) {
  contentLines.push(`INSERT OR REPLACE INTO content_connections (id, title, groups_json, active) VALUES (${sqlStr(cn.id)}, ${sqlStr(cn.title)}, ${sqlStr(JSON.stringify(cn.groups))}, 1);`);
}
for (const tl of timelines) {
  contentLines.push(`INSERT OR REPLACE INTO content_timelines (id, title, events_json, active) VALUES (${sqlStr(tl.id)}, ${sqlStr(tl.title)}, ${sqlStr(JSON.stringify(tl.events))}, 1);`);
}
contentLines.push(`INSERT OR REPLACE INTO app_meta (key, value) VALUES ('schedule_start', '2026-12-24');`);
contentLines.push(`INSERT OR REPLACE INTO app_meta (key, value) VALUES ('schedule_end', '2028-12-31');`);
contentLines.push(`INSERT OR REPLACE INTO app_meta (key, value) VALUES ('schedule_days', '${schedule.length}');`);

const schedLines = schedule.map(s =>
  `INSERT OR REPLACE INTO daily_schedule (puzzle_date, day_number, frame_movie_id, blur_char_id, zoom_char_id, trivia_ids_json, quote_ids_json, connection_id, timeline_id, is_override, updated_at) VALUES (${sqlStr(s.puzzle_date)}, ${s.day_number}, ${sqlStr(s.frame_movie_id)}, ${sqlStr(s.blur_char_id)}, ${sqlStr(s.zoom_char_id)}, ${sqlStr(JSON.stringify(s.trivia_ids))}, ${sqlStr(JSON.stringify(s.quote_ids))}, ${sqlStr(s.connection_id)}, ${sqlStr(s.timeline_id)}, 0, ${sqlStr(nowIso)});`
);

await fs.writeFile('/workspace/marvel-fan-games/migrations/0002_seed_content.sql', contentLines.join('\n') + '\n');
await fs.writeFile('/workspace/marvel-fan-games/migrations/0003_seed_schedule.sql', schedLines.join('\n') + '\n');

// Check for any same-day blur==zoom collisions or bad trivia counts
let blurZoomCollisions = 0;
let badTrivia = 0;
const triviaTierMap = Object.fromEntries(trivia.map(t => [t.id, t.tier]));
for (const s of schedule) {
  if (s.blur_char_id === s.zoom_char_id) blurZoomCollisions++;
  const tiers = s.trivia_ids.map(id => triviaTierMap[id]);
  if (
    tiers.length !== 10 ||
    tiers.filter(x => x === 'easy').length !== 3 ||
    tiers.filter(x => x === 'medium').length !== 3 ||
    tiers.filter(x => x === 'hard').length !== 3 ||
    tiers.filter(x => x === 'deep').length !== 1
  ) badTrivia++;
}

console.log(`Generated ${schedule.length} days (${schedule[0].puzzle_date} -> ${schedule[schedule.length - 1].puzzle_date})`);
console.log(`Content SQL lines: ${contentLines.length}, Schedule SQL lines: ${schedLines.length}`);
console.log(`Trivia answer index dist: ${JSON.stringify(ansDist)}, Quote answer index dist: ${JSON.stringify(qAnsDist)}`);
console.log(`Blur==Zoom collisions: ${blurZoomCollisions}, Bad trivia 3/3/3/1 days: ${badTrivia}`);
console.log('Day 1 preview:', JSON.stringify(schedule[0]));
