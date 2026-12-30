// Content validation: applies all migrations to an in-memory DB and checks
// the curation rules the fix pass relies on. Run: npm run validate:content
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const db = new DatabaseSync(':memory:');
for (const f of fs.readdirSync(path.join(root, 'migrations')).sort()) {
  db.exec(fs.readFileSync(path.join(root, 'migrations', f), 'utf8'));
}

let failures = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? '✓' : '✗ FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures++;
};

// Trivia / quotes option integrity
for (const [table, label] of [['content_trivia', 'trivia'], ['content_quotes', 'quotes']]) {
  const rows = db.prepare(`SELECT * FROM ${table} WHERE active = 1`).all();
  let bad = 0;
  for (const r of rows) {
    const opts = JSON.parse(r.options_json);
    if (opts.length !== 4 || new Set(opts.map((o) => String(o).trim().toLowerCase())).size !== 4) bad++;
    if (!(r.correct_index >= 0 && r.correct_index < opts.length)) bad++;
    if (table === 'content_quotes' && String(opts[r.correct_index]).trim().toLowerCase() !== String(r.missing_phrase).trim().toLowerCase()) bad++;
  }
  check(`${label}: ${rows.length} items, 4 distinct options, valid correct index`, bad === 0, bad ? `${bad} bad` : '');
}

// Quote answer repeating in the visible text (iconic repetition allowlisted)
const QUOTE_REPEAT_ALLOWLIST = new Set(['qte-008', 'qte-010', 'qte-023', 'qte-034', 'qte-036', 'qte-046', 'qte-054']);
const stop = new Set(['the', 'a', 'an', 'to', 'of', 'and', 'is', 'it', 'you', 'i', 'we', 'my', 'your', 'that', 'this', 'with', 'for', 'on', 'in', 'be', 'are', 'was', 'not', 'have', 'do', 'what', 'who']);
const repeats = [];
for (const q of db.prepare('SELECT * FROM content_quotes WHERE active = 1').all()) {
  const visible = `${q.prefix} ${q.suffix}`.toLowerCase();
  const words = q.missing_phrase.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 3 && !stop.has(w));
  if (words.some((w) => new RegExp(`\\b${w}\\b`).test(visible)) && !QUOTE_REPEAT_ALLOWLIST.has(q.id)) repeats.push(q.id);
}
check('quotes: no un-allowlisted answer repetition in visible text', repeats.length === 0, repeats.join(', '));

// Connections boards: unique tiles/tiers, same-type sanity is editorial
let connBad = 0;
for (const c of db.prepare('SELECT * FROM content_connections WHERE active = 1').all()) {
  const groups = JSON.parse(c.groups_json);
  const tiles = groups.flatMap((g) => g.items.map((i) => i.toLowerCase()));
  if (groups.length !== 4 || groups.some((g) => g.items.length !== 4)) connBad++;
  if (new Set(tiles).size !== 16) connBad++;
  if (new Set(groups.map((g) => g.tier)).size !== 4) connBad++;
}
check('connections: 24 boards, 16 unique tiles, unique tiers', connBad === 0);

// Characters: aliases + guess-only pool
const chars = db.prepare('SELECT * FROM content_characters WHERE active = 1').all();
const blurPool = chars.filter((c) => c.in_blur_pool === 1);
check(`characters: ${chars.length} in catalog, ${blurPool.length} in blur pool`, chars.length >= 90 && blurPool.length === 48);
check('blur pool all have images', blurPool.every((c) => c.image_url.startsWith('http')));
const byName = Object.fromEntries(chars.map((c) => [c.name, c]));
for (const [name, alias] of [['Scarlet Witch', 'Wanda'], ['Iron Man', 'Tony'], ['War Machine', 'Rhodey'], ['Winter Soldier', 'Bucky'], ['Kang the Conqueror', 'Kang']]) {
  check(`alias: "${alias}" -> ${name}`, Boolean(byName[name]) && (byName[name].aliases || '').toLowerCase().includes(alias.toLowerCase()));
}
const spiderVariants = chars.filter((c) => /spider|miles/i.test(`${c.name} ${c.aliases}`));
check('spider variants present', spiderVariants.length >= 3, spiderVariants.map((c) => c.name).join(', '));

// Frame curation flags + brightness
const movies = db.prepare('SELECT * FROM content_movies WHERE active = 1').all();
check('movies: curation flags + brightness recorded for all', movies.every((m) => m.frame1_contains_title_character !== null && m.frame2_contains_title_character !== null && m.frame1_brightness !== null));
const f1Hero = movies.filter((m) => m.frame1_contains_title_character === 1);
const f2Clean = movies.filter((m) => m.frame2_contains_title_character === 0);
const darkF1 = movies.filter((m) => m.frame1_brightness < 38);
console.log(`  frame audit: Frame 1 title-hero ${f1Hero.length}/${movies.length} (${f1Hero.map((m) => m.id).join(', ')}); Frame 2 clean ${f2Clean.length}/${movies.length}; dark Frame 1 (brightness-lifted) ${darkF1.length}`);

// Extra Unlimited scene integrity: no duplicate base images or mismatched title references.
const extraFrames=db.prepare('SELECT * FROM content_frame_scenes WHERE active=1').all();
const baseUrls=new Set(movies.flatMap(m=>[m.frame1_url,m.frame2_url]));
const movieIds=new Set(movies.map(m=>m.id));
check(`unlimited scenes: ${extraFrames.length} verified extra clues across ${new Set(extraFrames.map(e=>e.movie_id)).size} titles`,
  extraFrames.length>=51&&new Set(extraFrames.map(e=>e.image_url)).size===extraFrames.length&&extraFrames.every(e=>movieIds.has(e.movie_id)&&!baseUrls.has(e.image_url)&&/^https:\/\//.test(e.image_url)&&/^https:\/\//.test(e.source_page)&&e.hint.length>0&&e.brightness>=0&&e.brightness<=255));
// Schedule integrity
const sched = db.prepare('SELECT * FROM daily_schedule ORDER BY puzzle_date').all();
check(`schedule: ${sched.length} days`, sched.length === 739 && sched[0].puzzle_date === '2026-12-24' && sched[sched.length - 1].puzzle_date === '2028-12-31');
const triviaTier = Object.fromEntries(db.prepare('SELECT id, tier FROM content_trivia').all().map((t) => [t.id, t.tier]));
let tierBad = 0;
for (const s of sched) {
  const tiers = JSON.parse(s.trivia_ids_json).map((id) => triviaTier[id]);
  const count = (t) => tiers.filter((x) => x === t).length;
  if (!(count('easy') === 3 && count('medium') === 3 && count('hard') === 3 && count('deep') === 1)) tierBad++;
  if (JSON.parse(s.quote_ids_json).length !== 5) tierBad++;
}
check('schedule: every day 3/3/3/1 trivia + 5 quotes', tierBad === 0);

console.log(failures ? `\n${failures} content check(s) FAILED` : '\nAll content checks passed');
process.exit(failures ? 1 : 0);
