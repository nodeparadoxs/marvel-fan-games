import { incursion } from './incursion';
import { incursionV2 } from './incursion-v2';
import { liveGauntlet } from './live-gauntlet';
import { extraScenes, scenesFor, type FrameScene } from './frame-scenes';
import type { Env, UserRow, PublicUser, StreakRow, ConnGroup, TimelineEvent } from './types';
import { BOX_OFFICE_FILMS, boxOfficeFilm, EMOJI_PLOTS } from './content-extra';
import {
  randomId,
  randomToken,
  sha256Hex,
  hmacHex,
  sealRoundToken,
  openRoundToken,
  hashPassword,
  verifyPassword,
  getSessionToken,
  makeSessionCookie,
  clearSessionCookie,
  sessionExpiryIso,
} from './crypto';

const SCHEDULE_START = '2026-12-24';
const FRAME_MAX_GUESSES = 7;
const FRAME_BONUS_AFTER = 5;
// Blurry Hero is intentionally unlimited-guess: the round ends on a correct
// guess or a give-up (offered after 6 misses). 6 is par, not a cap.
const HERO_PAR_GUESSES = 6;
const HERO_GIVE_UP_AFTER = 6;
const CONN_MAX_MISTAKES = 4;
const TIMELINE_MAX_ATTEMPTS = 4;

const ALL_GAME_KEYS = ['frame', 'blur', 'boxoffice', 'trivia', 'quote', 'connections', 'timeline', 'overall'] as const;
const DAILY_GAME_KEYS = ['frame', 'blur', 'boxoffice', 'trivia', 'quote', 'connections', 'timeline'] as const;
const BOX_OFFICE_ROUNDS = 5;
const GAUNTLET_WIN_THRESHOLD = 4;

const SECURITY_HEADERS: Record<string, string> = {
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

function withSecurityHeaders(res: Response): Response {
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
    out.headers.set(k, v);
  }
  return out;
}

function json(data: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...SECURITY_HEADERS,
      ...extraHeaders,
    },
  });
}

function err(message: string, status = 400, extra?: Record<string, unknown>, extraHeaders?: Record<string, string>): Response {
  return json({ error: message, ...extra }, status, extraHeaders);
}

function isSafeDate(d: string | null | undefined): d is string {
  return typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);
}

function isSafeUrl(u: unknown): u is string {
  if (typeof u !== 'string') return false;
  try {
    const parsed = new URL(u.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

// UTC+14 is the earliest timezone on Earth; anything strictly past this is a future puzzle globally.
function maxAllowedDate(): string {
  return new Date(Date.now() + 14 * 3600_000).toISOString().slice(0, 10);
}

function addDays(dateStr: string, days: number): string {
  const d = new Date(dateStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function clientIp(request: Request): string {
  return (
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
    'unknown'
  );
}

function seededShuffle<T>(arr: T[], seedStr: string): T[] {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const rng = () => {
    h |= 0;
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}


/* ============================================================
   SEALED ROUND STATE — attempt state lives in a server-sealed
   token, never in client-supplied counts. Every guess must
   present the current token; the server validates it, applies
   the guess, and returns the next token. Spoofed wrongCount /
   attempt / mistakes fields from the client are ignored.
   ============================================================ */
interface FrameDeck {
  seed: string;
  pool: string;
  index: number;
  cycle: number;
  avoid?: string;
  sceneSeed?: string;
}
interface RoundState {
  v: 1;
  mode: 'daily' | 'unlimited' | 'bonus';
  game: string;
  date?: string;
  id?: string;
  n?: string;
  wrong?: number;
  frameDeck?: FrameDeck;
  frameFirst?: 1 | 2;
  frameScenes?: string[];
  guessed?: string[];
  ids?: string[];
  orders?: Record<string, number[]>;
  answered?: string[];
  solvedTiers?: string[];
  mistakes?: number;
  tried?: string[];
  attempts?: number;
  pairs?: Array<[string, string]>;
  index?: number;
  score?: number;
  finished?: boolean;
}

async function sealState(secret: string, state: RoundState): Promise<string> {
  return sealRoundToken(secret, state as unknown as Record<string, unknown>);
}

async function openState(secret: string, token: unknown): Promise<RoundState | null> {
  if (typeof token !== 'string' || !token) return null;
  const decoded = await openRoundToken<RoundState>(secret, token);
  if (!decoded || decoded.v !== 1 || typeof decoded.game !== 'string') return null;
  return decoded;
}

function isValidOptionIndex(value: unknown, optionCount: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < optionCount;
}

/** Deterministic option permutation so correct answers don't cluster by position. */
function optionOrder(seedStr: string, count: number): number[] {
  return seededShuffle(Array.from({ length: count }, (_, i) => i), seedStr);
}

function permuteOptions(options: string[], order: number[]): string[] {
  return order.map((i) => options[i]);
}

function randomOrder(count: number): number[] {
  const arr = Array.from({ length: count }, (_, i) => i);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** Pick 5 box-office matchups with a fair gross gap (>=8%), no film repeated. */
function pickBoxOfficePairs(seedStr: string | null, excludePairKeys: Set<string> = new Set()): Array<[string, string]> {
  const films = seedStr ? seededShuffle(BOX_OFFICE_FILMS, seedStr) : [...BOX_OFFICE_FILMS].sort(() => Math.random() - 0.5);
  const pairs: Array<[string, string]> = [];
  const used = new Set<string>();
  for (let pass = 0; pass < 3 && pairs.length < BOX_OFFICE_ROUNDS; pass++) {
    const minRatio = pass === 0 ? 1.08 : pass === 1 ? 1.03 : 1.0;
    for (const a of films) {
      if (pairs.length >= BOX_OFFICE_ROUNDS) break;
      if (used.has(a.id)) continue;
      const partner = films.find((b) => b.id !== a.id && !used.has(b.id)
        && Math.max(a.gross, b.gross) / Math.min(a.gross, b.gross) >= minRatio
        && !excludePairKeys.has([a.id, b.id].sort().join('|')));
      if (!partner) continue;
      pairs.push([a.id, partner.id]);
      used.add(a.id); used.add(partner.id);
    }
  }
  return pairs;
}

function boxOfficePayload(pairs: Array<[string, string]>) {
  return pairs.map(([aId, bId]) => {
    const a = boxOfficeFilm(aId)!; const b = boxOfficeFilm(bId)!;
    return { a: { id: a.id, title: a.title, year: a.year }, b: { id: b.id, title: b.title, year: b.year } };
  });
}

let cachedSecret: string | null = null;
async function getSigningSecret(env: Env): Promise<string> {
  if (env.TOKEN_SECRET && env.TOKEN_SECRET.length >= 16) return env.TOKEN_SECRET;
  if (cachedSecret) return cachedSecret;
  const row = await env.DB.prepare(`SELECT value FROM app_meta WHERE key = 'signing_secret'`).first<{ value: string }>();
  if (row?.value) {
    cachedSecret = row.value;
    return cachedSecret;
  }
  const generated = randomToken();
  await env.DB.prepare(
    `INSERT OR IGNORE INTO app_meta (key, value) VALUES ('signing_secret', ?)`
  ).bind(generated).run();
  const confirm = await env.DB.prepare(`SELECT value FROM app_meta WHERE key = 'signing_secret'`).first<{ value: string }>();
  cachedSecret = confirm?.value || generated;
  return cachedSecret;
}

export type ImageVariant = 'clear' | 'blur' | 'bright' | 'frame2' | 'frame2bright';

/**
 * Issue an opaque image URL for a specific server-baked variant. The clear
 * original is only ever issued after a round finishes (or for Frame 1 scene
 * stills); Blurry Hero and Frame 2 are served pre-transformed so the answer
 * cannot be read from the network tab / view-source.
 */
async function issueImageUrl(env: Env, secret: string, sourceUrl: string, variant: ImageVariant = 'clear'): Promise<string> {
  const token = (await hmacHex(secret, `img:${variant}:` + sourceUrl)).slice(0, 28);
  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT OR IGNORE INTO image_proxy_tokens (token, source_url, updated_at, variant) VALUES (?, ?, ?, ?)`
  ).bind(token, sourceUrl, now, variant).run();
  return `/api/img/${token}`;
}

/** Dark frames (mean luminance < 38/255 in the curation audit) get a brightness lift. */
function frameVariant(brightness: number | null | undefined): ImageVariant {
  return typeof brightness === 'number' && brightness < 38 ? 'bright' : 'clear';
}
function frame2Variant(brightness: number | null | undefined): ImageVariant {
  return typeof brightness === 'number' && brightness < 38 ? 'frame2bright' : 'frame2';
}

/**
 * Server-baked transform via images.weserv.nl (the Worker has no image
 * pipeline of its own and Cloudflare image transforms are not available on
 * this workers.dev route). If the transform fails we return an error rather
 * than ever falling back to the clear original.
 * - blur: downscale + blur; costume colors/silhouette read, face does not.
 * - bright: brightness lift for near-black night frames.
 * - frame2: left-side crop + soften, so the title hero (usually center
 *   frame) is not a dead giveaway; scene/prop/background carries the clue.
 */
function transformedImageUrl(sourceUrl: string, variant: ImageVariant): string {
  const base = `https://images.weserv.nl/?url=${encodeURIComponent(sourceUrl)}&output=jpg`;
  switch (variant) {
    case 'blur': return `${base}&w=180&blur=5`;
    case 'bright': return `${base}&mod=1.55,1.05,0`;
    case 'frame2': return `${base}&crop=720,900,0,0&blur=2`;
    case 'frame2bright': return `${base}&crop=720,900,0,0&blur=2&mod=1.5,1.05,0`;
    default: return sourceUrl;
  }
}

async function makeTimelineEventIds(secret: string, seed: string, count: number): Promise<string[]> {
  const ids: string[] = [];
  for (let i = 0; i < count; i++) {
    const h = await hmacHex(secret, `ev:${seed}:${i}`);
    ids.push(`e_${h.slice(0, 10)}`);
  }
  return ids;
}

async function checkRateLimit(
  env: Env,
  bucket: string,
  ip: string,
  limit: number,
  windowSeconds: number
): Promise<{ allowed: boolean; retryAfter: number }> {
  const key = `${bucket}:${ip}`;
  const nowSec = Math.floor(Date.now() / 1000);
  const existing = await env.DB.prepare(
    `SELECT window_start, count FROM rate_limits WHERE key = ?`
  ).bind(key).first<{ window_start: number; count: number }>();

  if (!existing || nowSec - existing.window_start >= windowSeconds) {
    await env.DB.prepare(
      `INSERT OR REPLACE INTO rate_limits (key, window_start, count) VALUES (?, ?, 1)`
    ).bind(key, nowSec).run();
    return { allowed: true, retryAfter: 0 };
  }
  if (existing.count >= limit) {
    const retryAfter = Math.max(1, windowSeconds - (nowSec - existing.window_start));
    return { allowed: false, retryAfter };
  }
  await env.DB.prepare(
    `UPDATE rate_limits SET count = count + 1 WHERE key = ?`
  ).bind(key).run();
  return { allowed: true, retryAfter: 0 };
}

function toPublicUser(u: UserRow): PublicUser {
  return { id: u.id, username: u.username, role: u.role, created_at: u.created_at };
}

async function getCurrentUser(request: Request, env: Env): Promise<UserRow | null> {
  const token = getSessionToken(request);
  if (!token) return null;
  const tokenHash = await sha256Hex(token);
  const now = new Date().toISOString();
  const row = await env.DB.prepare(
    `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?`
  ).bind(tokenHash, now).first<UserRow>();
  return row ?? null;
}

async function createSession(env: Env, userId: string): Promise<string> {
  const token = randomToken();
  const tokenHash = await sha256Hex(token);
  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)`
  ).bind(tokenHash, userId, sessionExpiryIso(), now).run();
  return token;
}

function effectiveCurrentStreak(current: number, lastDate: string | null, refDate: string): number {
  if (!lastDate || current <= 0) return 0;
  const yesterday = addDays(refDate, -1);
  if (lastDate >= yesterday) return current;
  return 0;
}

async function getUserStreaks(env: Env, userId: string, refDate?: string): Promise<Record<string, StreakRow>> {
  const today = refDate && isSafeDate(refDate) ? refDate : maxAllowedDate();
  const res = await env.DB.prepare(
    `SELECT game_key, current_streak, best_streak, last_played_date, total_played, total_won FROM user_streaks WHERE user_id = ?`
  ).bind(userId).all<StreakRow>();
  const map: Record<string, StreakRow> = {};
  for (const r of res.results || []) {
    map[r.game_key] = {
      ...r,
      current_streak: effectiveCurrentStreak(r.current_streak, r.last_played_date, today),
    };
  }
  return map;
}

async function bumpUserStreak(env: Env, userId: string, gameKey: string, dateStr: string, won: boolean): Promise<void> {
  const existing = await env.DB.prepare(
    `SELECT * FROM user_streaks WHERE user_id = ? AND game_key = ?`
  ).bind(userId, gameKey).first<StreakRow>();
  const prevDay = addDays(dateStr, -1);

  if (!existing) {
    await env.DB.prepare(
      `INSERT INTO user_streaks (user_id, game_key, current_streak, best_streak, last_played_date, total_played, total_won) VALUES (?, ?, ?, ?, ?, 1, ?)`
    ).bind(userId, gameKey, won ? 1 : 0, won ? 1 : 0, dateStr, won ? 1 : 0).run();
    return;
  }
  if (existing.last_played_date === dateStr) return;

  const isConsecutive = existing.last_played_date === prevDay;
  const newCurrent = won ? (isConsecutive ? existing.current_streak + 1 : 1) : 0;
  const newBest = Math.max(existing.best_streak, newCurrent);
  await env.DB.prepare(
    `UPDATE user_streaks SET current_streak = ?, best_streak = ?, last_played_date = ?, total_played = total_played + 1, total_won = total_won + ? WHERE user_id = ? AND game_key = ?`
  ).bind(newCurrent, newBest, dateStr, won ? 1 : 0, userId, gameKey).run();
}

async function getScheduleRow(env: Env, requestedDate: string): Promise<any> {
  const exact = await env.DB.prepare(
    `SELECT * FROM daily_schedule WHERE puzzle_date = ?`
  ).bind(requestedDate).first<any>();
  if (exact) return { ...exact, resolved_date: requestedDate };

  const countRow = await env.DB.prepare(`SELECT COUNT(*) as cnt FROM daily_schedule`).first<{ cnt: number }>();
  const total = countRow?.cnt || 1;
  const startMs = new Date(SCHEDULE_START + 'T00:00:00Z').getTime();
  const reqMs = new Date(requestedDate + 'T00:00:00Z').getTime();
  const diffDays = Math.floor((reqMs - startMs) / 86400_000);
  const dayNum = (((diffDays % total) + total) % total) + 1;
  const row = await env.DB.prepare(
    `SELECT * FROM daily_schedule WHERE day_number = ?`
  ).bind(dayNum).first<any>();
  if (!row) return null;
  return { ...row, resolved_date: requestedDate, day_number: Math.max(1, diffDays + 1) };
}

async function buildDailyPayload(env: Env, dateStr: string, includeAnswers = false) {
  const sched = await getScheduleRow(env, dateStr);
  if (!sched) return null;

  const secret = await getSigningSecret(env);
  const triviaIds: string[] = JSON.parse(sched.trivia_ids_json);
  const quoteIds: string[] = JSON.parse(sched.quote_ids_json);

  const [movie, blurChar, conn, timeline, triviaRes, quotesRes] = await Promise.all([
    env.DB.prepare(`SELECT * FROM content_movies WHERE id = ?`).bind(sched.frame_movie_id).first<any>(),
    env.DB.prepare(`SELECT * FROM content_characters WHERE id = ?`).bind(sched.blur_char_id).first<any>(),
    env.DB.prepare(`SELECT * FROM content_connections WHERE id = ?`).bind(sched.connection_id).first<any>(),
    env.DB.prepare(`SELECT * FROM content_timelines WHERE id = ?`).bind(sched.timeline_id).first<any>(),
    env.DB.prepare(`SELECT * FROM content_trivia WHERE id IN (${triviaIds.map(() => '?').join(',')})`).bind(...triviaIds).all<any>(),
    env.DB.prepare(`SELECT * FROM content_quotes WHERE id IN (${quoteIds.map(() => '?').join(',')})`).bind(...quoteIds).all<any>(),
  ]);

  const [frame1Proxy, frame2Proxy, blurProxy] = await Promise.all([
    movie && !includeAnswers ? issueImageUrl(env, secret, movie.frame1_url, frameVariant(movie.frame1_brightness)) : Promise.resolve(movie?.frame1_url || ''),
    movie && includeAnswers ? Promise.resolve(movie.frame2_url) : Promise.resolve(''),
    blurChar && !includeAnswers ? issueImageUrl(env, secret, blurChar.image_url, 'blur') : Promise.resolve(blurChar?.image_url || ''),
  ]);

  const triviaMap = new Map((triviaRes.results || []).map((t: any) => [t.id, t]));
  const orderedTrivia = triviaIds.map((id) => triviaMap.get(id)).filter(Boolean);
  const triviaOrders: Record<string, number[]> = {};
  for (const t of orderedTrivia) {
    triviaOrders[t.id] = optionOrder(`trivia:${dateStr}:${t.id}`, JSON.parse(t.options_json).length);
  }

  const quoteMap = new Map((quotesRes.results || []).map((q: any) => [q.id, q]));
  const orderedQuotes = quoteIds.map((id) => quoteMap.get(id)).filter(Boolean);
  const quoteOrders: Record<string, number[]> = {};
  for (const q of orderedQuotes) {
    quoteOrders[q.id] = optionOrder(`quote:${dateStr}:${q.id}`, JSON.parse(q.options_json).length);
  }

  const connGroups: ConnGroup[] = conn ? JSON.parse(conn.groups_json) : [];
  const allTiles = seededShuffle(
    connGroups.flatMap((g) => g.items),
    `conn-${dateStr}-${conn?.id || ''}`
  );

  const rawEvents: TimelineEvent[] = timeline ? JSON.parse(timeline.events_json) : [];
  const evIds = timeline ? await makeTimelineEventIds(secret, `daily:${dateStr}:${timeline.id}`, rawEvents.length) : [];
  const opaqueEvents = rawEvents.map((e, i) => ({
    id: evIds[i],
    label: e.label,
    ...(includeAnswers ? { year: e.year, note: e.note } : {}),
  }));
  const shuffledEvents = seededShuffle(opaqueEvents, `time-${dateStr}-${timeline?.id || ''}`);

  const boxPairs = pickBoxOfficePairs(`boxoffice:${dateStr}`);
  const dayNumber = Math.max(1, Math.floor((new Date(dateStr + 'T00:00:00Z').getTime() - new Date(SCHEDULE_START + 'T00:00:00Z').getTime()) / 86400_000) + 1);

  const [frameToken, blurToken, boxToken, triviaToken, quoteToken, connToken, timelineToken] = await Promise.all([
    sealState(secret, { v: 1, mode: 'daily', game: 'frame', date: dateStr, wrong: 0, guessed: [] }),
    sealState(secret, { v: 1, mode: 'daily', game: 'blur', date: dateStr, wrong: 0, guessed: [] }),
    sealState(secret, { v: 1, mode: 'daily', game: 'boxoffice', date: dateStr, pairs: boxPairs, index: 0, score: 0, answered: [] }),
    sealState(secret, { v: 1, mode: 'daily', game: 'trivia', date: dateStr, ids: triviaIds, orders: triviaOrders, answered: [] }),
    sealState(secret, { v: 1, mode: 'daily', game: 'quote', date: dateStr, ids: quoteIds, orders: quoteOrders, answered: [] }),
    sealState(secret, { v: 1, mode: 'daily', game: 'connections', date: dateStr, id: sched.connection_id, solvedTiers: [], mistakes: 0, tried: [] }),
    sealState(secret, { v: 1, mode: 'daily', game: 'timeline', date: dateStr, id: sched.timeline_id, attempts: 0 }),
  ]);

  return {
    date: dateStr,
    dayNumber,
    isOverride: Boolean(sched.is_override),
    frame: movie ? {
      frame1Url: frame1Proxy,
      stateToken: frameToken,
      ...(includeAnswers ? {
        frame1Hint: movie.frame1_hint,
        movieId: movie.id,
        title: movie.title,
        year: movie.year,
        mediaType: movie.media_type,
        frame2Url: frame2Proxy,
        frame2Hint: movie.frame2_hint,
      } : {}),
      maxGuesses: FRAME_MAX_GUESSES,
      bonusAfterWrong: FRAME_BONUS_AFTER,
    } : null,
    blur: blurChar ? {
      imageUrl: blurProxy,
      maxGuesses: HERO_PAR_GUESSES,
      parGuesses: HERO_PAR_GUESSES,
      teamClue: blurChar.team,
      stateToken: blurToken,
      ...(includeAnswers ? { charId: blurChar.id, name: blurChar.name, actor: blurChar.actor, team: blurChar.team, hint: blurChar.hint } : {}),
    } : null,
    boxoffice: {
      matchups: boxOfficePayload(boxPairs),
      max: BOX_OFFICE_ROUNDS,
      stateToken: boxToken,
      ...(includeAnswers ? { grosses: boxPairs.map(([a, b]) => [boxOfficeFilm(a)?.gross, boxOfficeFilm(b)?.gross]) } : {}),
    },
    trivia: orderedTrivia.map((t: any) => {
      const options = JSON.parse(t.options_json);
      const order = triviaOrders[t.id];
      return {
        id: t.id,
        tier: t.tier,
        question: t.question,
        options: permuteOptions(options, order),
        franchise: t.franchise,
        ...(includeAnswers ? { correctIndex: order.indexOf(t.correct_index), explanation: t.explanation } : {}),
      };
    }),
    triviaStateToken: triviaToken,
    quotes: orderedQuotes.map((q: any) => {
      const options = JSON.parse(q.options_json);
      const order = quoteOrders[q.id];
      return {
        id: q.id,
        prefix: q.prefix,
        suffix: q.suffix,
        options: permuteOptions(options, order),
        ...(includeAnswers ? {
          missingPhrase: q.missing_phrase,
          correctIndex: order.indexOf(q.correct_index),
          characterName: q.character_name,
          sourceTitle: q.source_title,
          year: q.year,
        } : {}),
      };
    }),
    quoteStateToken: quoteToken,
    connections: conn ? {
      id: conn.id,
      title: conn.title,
      tiles: allTiles,
      maxMistakes: CONN_MAX_MISTAKES,
      stateToken: connToken,
      ...(includeAnswers ? { groups: connGroups } : {}),
    } : null,
    timeline: timeline ? {
      id: timeline.id,
      title: timeline.title,
      orderMode: timeline.order_mode === 'release' ? 'release' : 'chronological',
      events: shuffledEvents,
      maxAttempts: TIMELINE_MAX_ATTEMPTS,
      stateToken: timelineToken,
      ...(includeAnswers ? { orderedEvents: rawEvents } : {}),
    } : null,
  };
}

function buildMovieFeedback(guessed: any | null, target: any) {
  if (!guessed) return undefined;
  return {
    year: guessed.year,
    yearDir: guessed.year === target.year ? 'exact' : guessed.year < target.year ? 'higher' : 'lower',
    phase: guessed.phase,
    phaseMatch: String(guessed.phase).toLowerCase() === String(target.phase).toLowerCase(),
    mediaType: guessed.media_type,
    mediaMatch: guessed.media_type === target.media_type,
  };
}

function buildCharFeedback(guessed: any | null, target: any) {
  if (!guessed) return undefined;
  return {
    team: guessed.team,
    teamMatch: String(guessed.team).toLowerCase() === String(target.team).toLowerCase(),
  };
}

/* ============================================================
   SHARED GUESS HANDLER (Daily + Unlimited)
   Validates: sealed state token (mode/game/date/puzzle match,
   not finished), guess IDs exist in the active catalog and
   aren't duplicates, question IDs belong to this round/day
   and weren't already answered, option indexes are integers
   in range, attempt/mistake counts come from the token only.
   ============================================================ */
async function handleGuess(env: Env, secret: string, mode: 'daily' | 'unlimited', dateStr: string | null, sched: any | null, body: any): Promise<Response> {
  const game = String(body?.game || '');
  if (game === 'zoom') return err('Zoomed Hero has been replaced by Box Office Duel.', 410);
  if (!(DAILY_GAME_KEYS as readonly string[]).includes(game)) return err('Unknown game type');

  const state = await openState(secret, body?.stateToken || body?.puzzleId);
  if (!state) return err('Invalid or expired round token. Refresh to start a fresh round.', 400);
  if (state.mode !== mode || state.game !== game) return err('Round token does not match this game.', 400);
  if (mode === 'daily' && state.date !== dateStr) return err('Round token is for a different day.', 400);
  if (state.finished) return err('This round is already finished.', 409);

  const next = async (patch: Partial<RoundState>, payload: Record<string, unknown>) => {
    const merged: RoundState = { ...state, ...patch };
    return json({ ...payload, stateToken: await sealState(secret, merged) });
  };

  if (game === 'frame') {
    const targetId = mode === 'daily' ? sched.frame_movie_id : state.id;
    const movie = await env.DB.prepare(`SELECT * FROM content_movies WHERE id = ?`).bind(targetId).first<any>();
    if (!movie) return err('Movie missing', 404);
    const guessId = String(body?.movieId || '');
    if (!guessId) return err('Pick a movie or show from the list.');
    if ((state.guessed || []).includes(guessId)) return err('You already guessed that title.', 409);
    const guessedMovie = await env.DB.prepare(`SELECT id, title, year, media_type, phase FROM content_movies WHERE id = ? AND active = 1`).bind(guessId).first<any>();
    if (!guessedMovie) return err('That title is not in the catalog.', 400);
    const wrongCount = state.wrong || 0;
    const correct = guessId === movie.id;
    const nextWrong = correct ? wrongCount : wrongCount + 1;
    const finished = correct || nextWrong >= FRAME_MAX_GUESSES;
    const unlockHint = nextWrong >= 3 || finished;
    if (mode === 'unlimited' && state.frameScenes?.length) {
      const sceneMap = new Map(scenesFor(movie, await extraScenes(env, movie.id), true).map(scene=>[scene.id,scene]));
      const scenes = state.frameScenes.map(id => sceneMap.get(id));
      if (scenes.some(scene => !scene)) return err('This frame set changed. Start a new frame to continue.', 409);
      const ordered = scenes as FrameScene[];
      const unlockedCount = finished ? ordered.length : Math.min(ordered.length, 1 + Math.floor(nextWrong / 2));
      // A clean scene is shown as a readable still. A scene containing the
      // hero is a softened side-crop until the round ends.
      const frameClues = await Promise.all(ordered.slice(1, unlockedCount).map(async scene => ({
        url: await issueImageUrl(env, secret, scene.url, scene.crop && !finished ? frame2Variant(scene.brightness) : frameVariant(scene.brightness)),
        hint: unlockHint ? scene.hint : undefined,
        clearUrl: finished && scene.crop ? await issueImageUrl(env, secret, scene.url, 'clear') : undefined,
      })));
      const firstBonus = frameClues[0];
      return next({ wrong: nextWrong, guessed:[...(state.guessed || []),guessId], finished }, {
        correct, finished, feedback:buildMovieFeedback(guessedMovie,movie),
        frame1Hint: unlockHint ? ordered[0].hint : undefined,
        frameClues,
        // Old cached clients can still play a two-frame round.
        frame2Url:firstBonus?.url, frame2ClearUrl:firstBonus?.clearUrl, frame2Hint:firstBonus?.hint,
        answer:finished ? {id:movie.id,title:movie.title,year:movie.year,mediaType:movie.media_type,phase:movie.phase} : undefined,
      });
    }
    const unlockFrame2 = nextWrong >= FRAME_BONUS_AFTER || finished;
    // Unlimited may start from the second curated scene. Keep its hint and
    // the bonus (opposite scene) paired with that sealed orientation.
    const reversed = mode === 'unlimited' && state.frameFirst === 2;
    const firstHint = reversed ? movie.frame2_hint : movie.frame1_hint;
    const bonusUrl = reversed ? movie.frame1_url : movie.frame2_url;
    const bonusHint = reversed ? movie.frame1_hint : movie.frame2_hint;
    const bonusBrightness = reversed ? movie.frame1_brightness : movie.frame2_brightness;
    const frame2Proxy = unlockFrame2 && !finished
      ? await issueImageUrl(env, secret, bonusUrl, frame2Variant(bonusBrightness))
      : undefined;
    const frame2Clear = finished ? await issueImageUrl(env, secret, bonusUrl, 'clear') : undefined;
    return next(
      { wrong: nextWrong, guessed: [...(state.guessed || []), guessId], finished },
      {
        correct, finished,
        feedback: buildMovieFeedback(guessedMovie, movie),
        frame1Hint: unlockHint ? firstHint : undefined,
        frame2Url: frame2Proxy,
        frame2ClearUrl: frame2Clear,
        frame2Hint: unlockFrame2 ? bonusHint : undefined,
        answer: finished ? { id: movie.id, title: movie.title, year: movie.year, mediaType: movie.media_type, phase: movie.phase } : undefined,
      },
    );
  }

  if (game === 'blur') {
    const targetId = mode === 'daily' ? sched.blur_char_id : state.id;
    const char = await env.DB.prepare(`SELECT * FROM content_characters WHERE id = ?`).bind(targetId).first<any>();
    if (!char) return err('Character missing', 404);
    const wrongCount = state.wrong || 0;
    const gaveUp = body?.giveUp === true && wrongCount >= HERO_GIVE_UP_AFTER;
    if (body?.giveUp === true && !gaveUp) return err(`Make at least ${HERO_GIVE_UP_AFTER} guesses before giving up.`, 400);
    const guessId = String(body?.charId || '');
    let guessedChar: any = null;
    if (!gaveUp) {
      if (!guessId) return err('Pick a hero from the list.');
      if ((state.guessed || []).includes(guessId)) return err('You already guessed that hero.', 409);
      guessedChar = await env.DB.prepare(`SELECT id, name, team FROM content_characters WHERE id = ? AND active = 1`).bind(guessId).first<any>();
      if (!guessedChar) return err('That hero is not in the catalog.', 400);
    }
    const correct = !gaveUp && guessId === char.id;
    const nextWrong = correct || gaveUp ? wrongCount : wrongCount + 1;
    const finished = correct || gaveUp; // unlimited guesses by design; par is HERO_PAR_GUESSES
    return next(
      { wrong: nextWrong, guessed: gaveUp ? (state.guessed || []) : [...(state.guessed || []), guessId], finished },
      {
        correct, finished, lost: finished && !correct, gaveUp,
        feedback: buildCharFeedback(guessedChar, char),
        clue: nextWrong >= 2 || finished ? char.hint : undefined,
        clearImageUrl: finished ? await issueImageUrl(env, secret, char.image_url, 'clear') : undefined,
        answer: finished ? { id: char.id, name: char.name, actor: char.actor, team: char.team, hint: char.hint } : undefined,
      },
    );
  }

  if (game === 'boxoffice') {
    const pairs = state.pairs || [];
    const index = state.index || 0;
    if (index >= pairs.length) return err('This duel is already finished.', 409);
    if (!isValidOptionIndex(body?.choice, 2)) return err('Pick one of the two films.', 400);
    const [aId, bId] = pairs[index];
    const a = boxOfficeFilm(aId); const b = boxOfficeFilm(bId);
    if (!a || !b) return err('Matchup data missing', 500);
    const correctChoice = a.gross >= b.gross ? 0 : 1;
    const correct = body.choice === correctChoice;
    const score = (state.score || 0) + (correct ? 1 : 0);
    const nextIndex = index + 1;
    const finished = nextIndex >= pairs.length;
    return next(
      { index: nextIndex, score, answered: [...(state.answered || []), `${aId}|${bId}`], finished },
      {
        correct, correctChoice, finished, score, index,
        grosses: [a.gross, b.gross],
        won: finished ? score >= 3 : undefined,
      },
    );
  }

  if (game === 'trivia' || game === 'quote') {
    const isTrivia = game === 'trivia';
    const questionId = String((isTrivia ? body?.questionId : body?.quoteId) || '');
    const ids = state.ids || [];
    if (!ids.includes(questionId)) return err('That question is not part of this round.', 400);
    if (mode === 'daily') {
      const schedIds: string[] = JSON.parse(isTrivia ? sched.trivia_ids_json : sched.quote_ids_json);
      if (!schedIds.includes(questionId)) return err('That question is not part of today’s set.', 400);
    }
    if ((state.answered || []).includes(questionId)) return err('You already answered that one.', 409);
    const table = isTrivia ? 'content_trivia' : 'content_quotes';
    const q = await env.DB.prepare(`SELECT * FROM ${table} WHERE id = ? AND active = 1`).bind(questionId).first<any>();
    if (!q) return err('Question not found', 404);
    const options: string[] = JSON.parse(q.options_json);
    if (!isValidOptionIndex(body?.optionIndex, options.length)) return err('Pick one of the listed answers.', 400);
    const order = state.orders?.[questionId] || options.map((_, i) => i);
    const pickedOriginal = order[body.optionIndex];
    const correct = pickedOriginal === q.correct_index;
    const correctIndex = order.indexOf(q.correct_index);
    const answered = [...(state.answered || []), questionId];
    const finished = answered.length >= ids.length;
    const payload: Record<string, unknown> = isTrivia
      ? { correct, correctIndex, explanation: q.explanation, finished }
      : {
          correct, correctIndex, finished,
          missingPhrase: q.missing_phrase,
          characterName: q.character_name,
          sourceTitle: q.source_title,
          year: q.year,
        };
    return next({ answered, finished }, payload);
  }

  if (game === 'connections') {
    const boardId = mode === 'daily' ? sched.connection_id : state.id;
    const conn = await env.DB.prepare(`SELECT * FROM content_connections WHERE id = ?`).bind(boardId).first<any>();
    if (!conn) return err('Connections puzzle missing', 404);
    const groups: ConnGroup[] = JSON.parse(conn.groups_json);
    const allTiles = new Set(groups.flatMap((g) => g.items));
    const picked: string[] = Array.isArray(body?.items) ? body.items.map(String) : [];
    if (picked.length !== 4 || new Set(picked).size !== 4) return err('Select exactly 4 different tiles');
    if (picked.some((t) => !allTiles.has(t))) return err('Those tiles are not on this board.', 400);
    const solvedTiers = new Set<string>(state.solvedTiers || []);
    const solvedItems = new Set(groups.filter((g) => solvedTiers.has(g.tier)).flatMap((g) => g.items));
    if (picked.some((t) => solvedItems.has(t))) return err('One of those tiles is already solved.', 400);
    const key = [...picked].sort().join('|');
    if ((state.tried || []).includes(key)) {
      return next({}, { match: false, alreadyTried: true, oneAway: false, finished: false, won: false });
    }
    const pickedSet = new Set(picked);
    let matchedGroup: ConnGroup | null = null;
    let oneAway = false;
    for (const g of groups) {
      if (solvedTiers.has(g.tier)) continue;
      const overlap = g.items.filter((it) => pickedSet.has(it)).length;
      if (overlap === 4) { matchedGroup = g; break; }
      if (overlap === 3) oneAway = true;
    }
    const tried = [...(state.tried || []), key];
    if (matchedGroup) {
      const nextTiers = [...solvedTiers, matchedGroup.tier];
      const won = nextTiers.length === 4;
      return next(
        { solvedTiers: nextTiers, tried, finished: won },
        { match: true, group: matchedGroup, oneAway: false, finished: won, won, solved: nextTiers.length },
      );
    }
    const mistakes = (state.mistakes || 0) + 1;
    const lost = mistakes >= CONN_MAX_MISTAKES;
    return next(
      { mistakes, tried, finished: lost },
      {
        match: false, oneAway, finished: lost, won: false,
        mistakes, mistakesRemaining: Math.max(0, CONN_MAX_MISTAKES - mistakes),
        solved: solvedTiers.size,
        revealGroups: lost ? groups : undefined,
      },
    );
  }

  if (game === 'timeline') {
    const boardId = mode === 'daily' ? sched.timeline_id : state.id;
    const tl = await env.DB.prepare(`SELECT * FROM content_timelines WHERE id = ?`).bind(boardId).first<any>();
    if (!tl) return err('Timeline puzzle missing', 404);
    const events: TimelineEvent[] = JSON.parse(tl.events_json);
    const seed = mode === 'daily' ? `daily:${dateStr}:${tl.id}` : `unl:${state.n || ''}:${tl.id}`;
    const evIds = await makeTimelineEventIds(secret, seed, events.length);
    const idToIdx = new Map(evIds.map((id, i) => [id, i]));
    const submitted: string[] = Array.isArray(body?.order) ? body.order.map(String) : [];
    if (submitted.length !== events.length) return err('Order must include all 5 events');
    const mapped = submitted.map((eid) => idToIdx.get(eid));
    if (mapped.some((m) => m === undefined) || new Set(mapped).size !== events.length) {
      return err('Invalid event order payload', 400);
    }
    const attempt = (state.attempts || 0) + 1;
    const positions = mapped.map((evIdx, pos) => evIdx === pos);
    const exactCount = positions.filter(Boolean).length;
    const won = exactCount === events.length;
    const finished = won || attempt >= TIMELINE_MAX_ATTEMPTS;
    return next(
      { attempts: attempt, finished },
      { correct: won, positions, exactCount, finished, won, attempt, orderedEvents: finished ? events : undefined },
    );
  }

  return err('Unknown game type');
}

async function findScheduleReferences(
  env: Env,
  kind: 'movie' | 'character' | 'connection' | 'timeline' | 'trivia' | 'quote',
  id: string
): Promise<string[]> {
  if (kind === 'movie') {
    const res = await env.DB.prepare(`SELECT puzzle_date FROM daily_schedule WHERE frame_movie_id = ? ORDER BY puzzle_date ASC`).bind(id).all<{ puzzle_date: string }>();
    return (res.results || []).map((r) => r.puzzle_date);
  }
  if (kind === 'character') {
    const res = await env.DB.prepare(`SELECT puzzle_date FROM daily_schedule WHERE blur_char_id = ? ORDER BY puzzle_date ASC`).bind(id).all<{ puzzle_date: string }>();
    return (res.results || []).map((r) => r.puzzle_date);
  }
  if (kind === 'connection') {
    const res = await env.DB.prepare(`SELECT puzzle_date FROM daily_schedule WHERE connection_id = ? ORDER BY puzzle_date ASC`).bind(id).all<{ puzzle_date: string }>();
    return (res.results || []).map((r) => r.puzzle_date);
  }
  if (kind === 'timeline') {
    const res = await env.DB.prepare(`SELECT puzzle_date FROM daily_schedule WHERE timeline_id = ? ORDER BY puzzle_date ASC`).bind(id).all<{ puzzle_date: string }>();
    return (res.results || []).map((r) => r.puzzle_date);
  }
  const col = kind === 'trivia' ? 'trivia_ids_json' : 'quote_ids_json';
  const res = await env.DB.prepare(`SELECT puzzle_date, ${col} as ids_json FROM daily_schedule WHERE ${col} LIKE ? ORDER BY puzzle_date ASC`).bind(`%"${id}"%`).all<{ puzzle_date: string; ids_json: string }>();
  const matched: string[] = [];
  for (const r of res.results || []) {
    try {
      const arr = JSON.parse(r.ids_json);
      if (Array.isArray(arr) && arr.includes(id)) matched.push(r.puzzle_date);
    } catch {}
  }
  return matched;
}

function scheduleConflict(kindLabel: string, dates: string[]): Response {
  const preview = dates.slice(0, 6).join(', ');
  const more = dates.length > 6 ? ` (+ ${dates.length - 6} more)` : '';
  return err(
    `Cannot delete this ${kindLabel}: it is used by ${dates.length} scheduled day(s): ${preview}${more}. Reassign those days first.`,
    409,
    { dates }
  );
}

async function readBody<T = any>(request: Request): Promise<T | null> {
  try {
    return (await request.json()) as T;
  } catch {
    return null;
  }
}

async function requireAdmin(request: Request, env: Env): Promise<UserRow | Response> {
  const user = await getCurrentUser(request, env);
  if (!user) return err('Authentication required', 401);
  if (user.role !== 'admin') return err('Admin privileges required', 403);
  return user;
}


// The built frontend for this release is committed under /release because the
// deploy path available here can update the Worker script but not re-upload static assets.
const RELEASE_FRONTEND_BASE = 'https://raw.githubusercontent.com/nodeparadoxs/marvel-fan-games/main/release';
// Must match <meta name="arcade-build"> in index.html. If the deployed
// ASSETS bundle is from an older build (worker-only deploy), the SPA shell
// is served from the committed release/ copy on GitHub instead.
const FRONTEND_BUILD = '2026-12-30-incursion-v2-live4';

async function serveReleasedFrontend(request: Request, path: string): Promise<Response | null> {
  // Fallback only: the caller tries the deployed ASSETS bundle first. This
  // covers worker-only deploys where static assets were not re-uploaded, by
  // serving the committed release/ copy from GitHub for any hashed asset.
  if (request.method !== 'GET' && request.method !== 'HEAD') return null;
  let sourcePath: string | null = null;
  let contentType = 'text/html; charset=utf-8';
  if (/^\/assets\/[A-Za-z0-9._-]+\.js$/.test(path)) {
    sourcePath = path;
    contentType = 'text/javascript; charset=utf-8';
  } else if (/^\/assets\/[A-Za-z0-9._-]+\.css$/.test(path)) {
    sourcePath = path;
    contentType = 'text/css; charset=utf-8';
  } else if (/^\/incursion\/(atlas|dome|tower)\.(webp|png)$/.test(path)) {
    sourcePath = path;
    contentType = path.endsWith('.webp') ? 'image/webp' : 'image/png';
  } else if (!path.startsWith('/assets/') && !path.includes('.')) {
    sourcePath = '/index.html';
  }
  if (!sourcePath) return null;
  try {
    const upstream = await fetch(RELEASE_FRONTEND_BASE + sourcePath, {
      headers: { 'User-Agent': 'marvel-fan-games-worker' },
    });
    if (!upstream.ok) return null;
    const headers = new Headers();
    headers.set('Content-Type', contentType);
    headers.set('Cache-Control', 'public, max-age=60');
    const body = request.method === 'HEAD' ? null : await upstream.arrayBuffer();
    return new Response(body, { status: 200, headers });
  } catch {
    return null;
  }
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;
    const isHttps = url.protocol === 'https:';
    const ip = clientIp(request);

    try {
      // A version URL is a review surface, not a second copy of the account/admin APIs.
      if (url.hostname.endsWith('-marvel-fan-games.stuff4rad.workers.dev')) {
        const previewPath = path === '/incursion' || path === '/incursion/v2' || path === '/incursion/legacy' || path === '/api/incursion/v2' || path === '/api/incursion' || path.startsWith('/assets/') || /^\/incursion\/(atlas|dome|tower)\.webp$/.test(path) || path.startsWith('/api/img/');
        if (path === '/robots.txt') return new Response('User-agent: *\nDisallow: /\n', {headers:{'Content-Type':'text/plain','X-Robots-Tag':'noindex'}});
        if (!previewPath) {
          if (path.startsWith('/api/')) return err('Not available on the Incursion preview',404);
          return Response.redirect('https://marvel-fan-games.stuff4rad.workers.dev'+path,302);
        }
      }
      // Real robots.txt disallowing /admin and /api/
      if (path === '/robots.txt') {
        return new Response(`User-agent: *\nDisallow: /admin\nDisallow: /api/\nSitemap: ${url.origin}/sitemap.xml\n`, {
          status: 200,
          headers: {
            'Content-Type': 'text/plain; charset=utf-8',
            'Cache-Control': 'public, max-age=3600',
            ...SECURITY_HEADERS,
          },
        });
      }

      // Real sitemap.xml (was returning the SPA shell)
      if (path === '/sitemap.xml') {
        const games = ['frame', 'blur', 'boxoffice', 'trivia', 'quote', 'connections', 'timeline'];
        const urls: string[] = ['/', '/archive', '/unlimited', '/bonus', '/gauntlet', '/incursion'];
        for (const g of games) urls.push(`/daily/${g}`, `/unlimited/${g}`);
        for (const b of ['whosaid', 'emoji', 'casting']) urls.push(`/bonus/${b}`);
        const today = maxAllowedDate();
        for (let d = SCHEDULE_START; d <= today; d = addDays(d, 1)) urls.push(`/archive/${d}`);
        const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${url.origin}${u}</loc></url>`).join('\n')}\n</urlset>\n`;
        return new Response(body, {
          status: 200,
          headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600', ...SECURITY_HEADERS },
        });
      }

      // Unknown file-like paths and unknown top-level routes must not silently
      // serve the home page (e.g. /sitemap.xml, /past, /history).
      if (!path.startsWith('/api/') && !path.startsWith('/assets/')) {
        const known = path === '/' || /^\/(daily|unlimited|bonus|archive|admin|incursion|gauntlet)(\/|$)/.test(path);
        if (!known) {
          const isFile = /\.[a-z0-9]+$/i.test(path);
          return new Response(
            isFile ? 'Not found\n' : `<!doctype html><title>Not found — Arcade 616</title><body style="font-family:system-ui;background:#0b0d14;color:#f3f5fa;padding:40px"><h1>That page is in another universe.</h1><p><a style="color:#f5b731" href="/">Play The Daily Gauntlet</a> · <a style="color:#f5b731" href="/archive">Past days archive</a></p></body>`,
            { status: 404, headers: { 'Content-Type': isFile ? 'text/plain; charset=utf-8' : 'text/html; charset=utf-8', ...SECURITY_HEADERS } },
          );
        }
      }

      // Non-API requests -> Static Assets (with SPA fallback) + security headers
      if (!path.startsWith('/api/')) {
        const assetRes = await env.ASSETS.fetch(request);
        const assetType = assetRes.headers.get('Content-Type') || '';
        // SPA fallback returns index.html for missing hashed assets; in that
        // case (worker-only deploy) fall back to the GitHub release/ copy.
        const assetMiss = (path.startsWith('/assets/') || /^\/incursion\/[^/]+\.[a-z0-9]+$/i.test(path)) && assetType.includes('text/html');
        if (assetRes.ok && !assetMiss) {
          if (assetType.includes('text/html')) {
            const html = await assetRes.clone().text();
            if (!html.includes(FRONTEND_BUILD)) {
              const released = await serveReleasedFrontend(request, path);
              if (released) return withSecurityHeaders(released);
            }
          }
          return withSecurityHeaders(assetRes);
        }
        const released = await serveReleasedFrontend(request, path);
        if (released) return withSecurityHeaders(released);
        if (assetMiss) return new Response('Asset not found', { status:404, headers:SECURITY_HEADERS });
        return withSecurityHeaders(assetRes);
      }

      if (path === '/api/incursion' || path === '/api/incursion/v2') {
        if (method !== 'POST') return err('Method not allowed', 405, undefined, { Allow: 'POST' });
        const origin = request.headers.get('Origin');
        if (origin !== url.origin) return err('Cross-origin request', 403);
        // One atomic increment for co-op polling. Allow a full 16-agent room
        // behind one NAT; room creation has separate limits in its handler.
        const now = Math.floor(Date.now()/1000), cutoff = now - 60;
        const rate = await env.DB.prepare(`INSERT INTO rate_limits(key,window_start,count) VALUES(?,?,1)
          ON CONFLICT(key) DO UPDATE SET
            count=CASE WHEN window_start<=? THEN 1 ELSE count+1 END,
            window_start=CASE WHEN window_start<=? THEN excluded.window_start ELSE window_start END
          WHERE window_start<=? OR count<600 RETURNING count`).bind('incursion:'+ip,now,cutoff,cutoff,cutoff).first<{count:number}>();
        if (!rate) return err('Slow down and retry shortly', 429, undefined, {'Retry-After':'60'});
        return withSecurityHeaders(await (path.endsWith('/v2') ? incursionV2 : incursion)(request, env, async (source,blur,brightness) => issueImageUrl(env, await getSigningSecret(env), source, blur ? 'blur' : frameVariant(brightness)), ip));
      }
      if (path.startsWith('/api/gauntlet/')) {
        if (method === 'POST' && path.endsWith('/join')) {
          const rl = await checkRateLimit(env, 'live_join', ip, 20, 60);
          if (!rl.allowed) return err('Too many joins. Try again shortly.', 429);
        }
        return withSecurityHeaders(await liveGauntlet(request, env, path.endsWith('/presence') ? null : await getCurrentUser(request, env)));
      }

      // === OPAQUE IMAGE PROXY ===
      const imgMatch = path.match(/^\/api\/img\/([a-f0-9]{16,48})$/);
      if (imgMatch && (method === 'GET' || method === 'HEAD')) {
        const token = imgMatch[1];
        const cache = caches.default;
        const cacheKey = new Request(url.toString(), { method: 'GET' });
        const hit = await cache.match(cacheKey);
        if (hit) {
          return withSecurityHeaders(method === 'HEAD' ? new Response(null, { status: hit.status, headers: hit.headers }) : hit);
        }

        const row = await env.DB.prepare(
          `SELECT source_url, variant FROM image_proxy_tokens WHERE token = ?`
        ).bind(token).first<{ source_url: string; variant: string }>();
        if (!row || !isSafeUrl(row.source_url)) {
          return err('Image not found', 404);
        }
        const variant = (['clear', 'blur', 'bright', 'frame2', 'frame2bright'].includes(row.variant) ? row.variant : 'clear') as ImageVariant;
        // Transformed variants are fetched from the image transformer only;
        // on failure we error out below instead of leaking the clear original.
        const upstreamUrl = variant === 'clear' ? row.source_url : transformedImageUrl(row.source_url, variant);

        const fetchImg = async (withReferer: boolean) => {
          const srcUrl = new URL(upstreamUrl);
          const headers: Record<string, string> = {
            'User-Agent': 'Mozilla/5.0 (compatible; AssembleDailyBot/1.0)',
            'Accept': 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
          };
          if (withReferer) headers['Referer'] = srcUrl.origin + '/';
          return fetch(upstreamUrl, { headers, cf: { cacheTtl: 86400, cacheEverything: true } } as RequestInit);
        };

        let upstream = await fetchImg(false);
        if (variant === 'clear' && !upstream.ok && (upstream.status === 403 || upstream.status === 401)) {
          upstream = await fetchImg(true);
        }
        if (!upstream.ok) {
          return err('Upstream image unavailable', 502);
        }

        const ct = upstream.headers.get('Content-Type') || '';
        if (!ct.toLowerCase().startsWith('image/')) {
          return err('Upstream resource is not an image', 502);
        }

        const outHeaders = new Headers({
          'Content-Type': ct,
          'Cache-Control': 'public, max-age=86400, s-maxage=86400',
          ...SECURITY_HEADERS,
        });
        const cl = upstream.headers.get('Content-Length');
        if (cl) outHeaders.set('Content-Length', cl);

        const resp = new Response(upstream.body, { status: 200, headers: outHeaders });
        ctx.waitUntil(cache.put(cacheKey, resp.clone()));
        return method === 'HEAD' ? new Response(null, { status: 200, headers: outHeaders }) : resp;
      }

      // === HEALTH ===
      if (path === '/api/health' && method === 'GET') {
        const counts = await Promise.all([
          env.DB.prepare('SELECT COUNT(*) as c FROM content_movies WHERE active = 1').first<{ c: number }>(),
          env.DB.prepare('SELECT COUNT(*) as c FROM content_characters WHERE active = 1').first<{ c: number }>(),
          env.DB.prepare('SELECT COUNT(*) as c FROM content_trivia WHERE active = 1').first<{ c: number }>(),
          env.DB.prepare('SELECT COUNT(*) as c FROM content_quotes WHERE active = 1').first<{ c: number }>(),
          env.DB.prepare('SELECT COUNT(*) as c FROM content_connections WHERE active = 1').first<{ c: number }>(),
          env.DB.prepare('SELECT COUNT(*) as c FROM content_timelines WHERE active = 1').first<{ c: number }>(),
          env.DB.prepare('SELECT COUNT(*) as c FROM daily_schedule').first<{ c: number }>(),
        ]);
        return json({
          ok: true,
          counts: {
            movies: counts[0]?.c || 0,
            characters: counts[1]?.c || 0,
            trivia: counts[2]?.c || 0,
            quotes: counts[3]?.c || 0,
            connections: counts[4]?.c || 0,
            timelines: counts[5]?.c || 0,
            scheduleDays: counts[6]?.c || 0,
            boxOfficeFilms: BOX_OFFICE_FILMS.length,
          },
        });
      }

      // === CATALOG ===
      if (path === '/api/catalog' && method === 'GET') {
        const [movies, characters, metaRes] = await Promise.all([
          env.DB.prepare(`SELECT id, title, year, media_type, phase FROM content_movies WHERE active = 1 ORDER BY title ASC`).all<any>(),
          env.DB.prepare(`SELECT id, name, actor, team, aliases FROM content_characters WHERE active = 1 ORDER BY name ASC`).all<any>(),
          env.DB.prepare(`SELECT key, value FROM app_meta WHERE key != 'signing_secret'`).all<{ key: string; value: string }>(),
        ]);
        const meta = Object.fromEntries((metaRes.results || []).map((r) => [r.key, r.value]));
        return json({
          movies: movies.results || [],
          characters: characters.results || [],
          meta,
        });
      }

      // === AUTH ===
      if (path === '/api/auth/me' && method === 'GET') {
        const user = await getCurrentUser(request, env);
        if (!user) return json({ user: null, streaks: {} });
        const refDate = isSafeDate(url.searchParams.get('date')) && url.searchParams.get('date')! <= maxAllowedDate()
          ? url.searchParams.get('date')!
          : maxAllowedDate();
        const streaks = await getUserStreaks(env, user.id, refDate);
        return json({ user: toPublicUser(user), streaks });
      }

      if (path === '/api/auth/signup' && method === 'POST') {
        const rl = await checkRateLimit(env, 'signup', ip, 10, 900);
        if (!rl.allowed) return err('Too many signup attempts. Please try again later.', 429, undefined, { 'Retry-After': String(rl.retryAfter) });

        const body = await readBody<{ username?: string; password?: string }>(request);
        const username = (body?.username || '').trim();
        const password = body?.password || '';
        if (!/^[a-zA-Z0-9_.-]{3,24}$/.test(username)) {
          return err('Username must be 3–24 characters (letters, numbers, _, ., -)');
        }
        if (password.length < 8 || password.length > 128) {
          return err('Password must be at least 8 characters');
        }
        const exists = await env.DB.prepare(`SELECT id FROM users WHERE username = ?`).bind(username).first();
        if (exists) return err('That username is already taken', 409);

        const { hash, salt } = await hashPassword(password);
        const userId = randomId('usr');
        const now = new Date().toISOString();
        await env.DB.prepare(
          `INSERT INTO users (id, username, password_hash, password_salt, role, created_at) VALUES (?, ?, ?, ?, 'user', ?)`
        ).bind(userId, username, hash, salt, now).run();

        const token = await createSession(env, userId);
        return json(
          { user: { id: userId, username, role: 'user', created_at: now }, streaks: {} },
          201,
          { 'Set-Cookie': makeSessionCookie(token, isHttps) }
        );
      }

      if (path === '/api/auth/login' && method === 'POST') {
        const rl = await checkRateLimit(env, 'login', ip, 15, 900);
        if (!rl.allowed) return err('Too many login attempts. Please try again later.', 429, undefined, { 'Retry-After': String(rl.retryAfter) });

        const body = await readBody<{ username?: string; password?: string }>(request);
        const username = (body?.username || '').trim();
        const password = body?.password || '';
        const user = await env.DB.prepare(`SELECT * FROM users WHERE username = ?`).bind(username).first<UserRow>();
        if (!user || !(await verifyPassword(password, user.password_hash, user.password_salt))) {
          return err('Invalid username or password', 401);
        }
        const token = await createSession(env, user.id);
        const streaks = await getUserStreaks(env, user.id);
        return json(
          { user: toPublicUser(user), streaks },
          200,
          { 'Set-Cookie': makeSessionCookie(token, isHttps) }
        );
      }

      if (path === '/api/auth/logout' && method === 'POST') {
        const token = getSessionToken(request);
        if (token) {
          await env.DB.prepare(`DELETE FROM sessions WHERE token_hash = ?`).bind(await sha256Hex(token)).run();
        }
        return json({ ok: true }, 200, { 'Set-Cookie': clearSessionCookie(isHttps) });
      }

      if (path === '/api/streaks/sync' && method === 'POST') {
        const user = await getCurrentUser(request, env);
        if (!user) return err('Sign in required', 401);
        const body = await readBody<{ streaks?: Record<string, { current: number; best: number; lastDate: string | null; played: number; won: number }> }>(request);
        const incoming = body?.streaks || {};
        const maxD = maxAllowedDate();
        for (const key of ALL_GAME_KEYS) {
          const s = incoming[key];
          if (!s) continue;
          const safeLast = isSafeDate(s.lastDate) && s.lastDate <= maxD ? s.lastDate : null;
          const safeCur = effectiveCurrentStreak(Math.max(0, s.current | 0), safeLast, maxD);
          const safeBest = Math.max(0, s.best | 0, safeCur);
          const safePlayed = Math.max(0, s.played | 0);
          const safeWon = Math.min(safePlayed, Math.max(0, s.won | 0));
          const cur = await env.DB.prepare(`SELECT * FROM user_streaks WHERE user_id = ? AND game_key = ?`).bind(user.id, key).first<StreakRow>();
          if (!cur) {
            await env.DB.prepare(
              `INSERT INTO user_streaks (user_id, game_key, current_streak, best_streak, last_played_date, total_played, total_won) VALUES (?, ?, ?, ?, ?, ?, ?)`
            ).bind(user.id, key, safeCur, safeBest, safeLast, safePlayed, safeWon).run();
          } else {
            const pickLast = safeLast && (!cur.last_played_date || safeLast > cur.last_played_date) ? safeLast : cur.last_played_date;
            const effCur = effectiveCurrentStreak(cur.current_streak, cur.last_played_date, maxD);
            await env.DB.prepare(
              `UPDATE user_streaks SET current_streak = ?, best_streak = ?, last_played_date = ?, total_played = ?, total_won = ? WHERE user_id = ? AND game_key = ?`
            ).bind(
              Math.max(effCur, safeCur),
              Math.max(cur.best_streak, safeBest),
              pickLast,
              Math.max(cur.total_played, safePlayed),
              Math.max(cur.total_won, safeWon),
              user.id,
              key
            ).run();
          }
        }
        return json({ streaks: await getUserStreaks(env, user.id, maxD) });
      }

      // === DAILY PUZZLE ===
      if (path === '/api/daily' && method === 'GET') {
        const reqDate = url.searchParams.get('date');
        const dateStr = isSafeDate(reqDate) ? reqDate : todayUtc();
        if (dateStr > maxAllowedDate()) {
          return err('Future daily puzzles are locked until release day.', 403);
        }
        const payload = await buildDailyPayload(env, dateStr, false);
        if (!payload) return err('No daily puzzle found', 404);

        const user = await getCurrentUser(request, env);
        let progress: Record<string, any> = {};
        if (user) {
          const rows = await env.DB.prepare(
            `SELECT game_key, status, guesses_json, score, max_score FROM daily_progress WHERE user_id = ? AND puzzle_date = ?`
          ).bind(user.id, dateStr).all<any>();
          for (const r of rows.results || []) {
            let parsedState: any = null;
            try { parsedState = JSON.parse(r.guesses_json); } catch {}
            progress[r.game_key] = { status: r.status, state: parsedState, score: r.score, maxScore: r.max_score };
          }
        }
        return json({ ...payload, progress });
      }

      // === DAILY GUESS VERIFICATION (sealed state token) ===
      if (path === '/api/daily/guess' && method === 'POST') {
        const body = await readBody<any>(request);
        if (!body || !isSafeDate(body.date)) return err('A valid puzzle date is required.', 400);
        const dateStr = body.date;
        if (dateStr > maxAllowedDate()) {
          return err('Future daily puzzles are locked until release day.', 403);
        }
        const sched = await getScheduleRow(env, dateStr);
        if (!sched) return err('Puzzle not found', 404);
        const secret = await getSigningSecret(env);
        return handleGuess(env, secret, 'daily', dateStr, sched, body);
      }

      // === SAVE DAILY RESULT & UPDATE SERVER STREAK ===
      if (path === '/api/daily/complete' && method === 'POST') {
        const user = await getCurrentUser(request, env);
        if (!user) return json({ ok: false, guest: true });
        const body = await readBody<{
          date?: string; game?: string; status?: 'in_progress' | 'won' | 'lost';
          state?: unknown; guesses?: unknown[]; score?: number; maxScore?: number;
        }>(request);
        if (!body || !isSafeDate(body.date)) return err('A valid puzzle date is required.', 400);
        const dateStr = body.date;
        if (dateStr > maxAllowedDate()) {
          return err('Future daily puzzles are locked until release day.', 403);
        }
        const game = String(body?.game || '');
        if (!(DAILY_GAME_KEYS as readonly string[]).includes(game)) {
          return err('Invalid game key');
        }
        const status = body?.status === 'won' ? 'won' : body?.status === 'lost' ? 'lost' : 'in_progress';
        const maxByGame: Record<string, number> = { frame: 7, blur: 50, boxoffice: 5, trivia: 10, quote: 5, connections: 4, timeline: 5 }; // blur score = guesses used (unlimited, par 6)
        const maxScore = maxByGame[game];
        const score = Number(body?.score || 0);
        if (!Number.isInteger(score) || score < 0 || score > maxScore) return err('Invalid score for this game.', 400);
        const savedPayload = body?.state !== undefined ? body.state : (body?.guesses || []);
        const savedJson = JSON.stringify(savedPayload);
        if (savedJson.length > 20000) return err('Saved state is too large.', 400);
        const now = new Date().toISOString();
        await env.DB.prepare(
          `INSERT INTO daily_progress (user_id, puzzle_date, game_key, status, guesses_json, score, max_score, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(user_id, puzzle_date, game_key) DO UPDATE SET status=excluded.status, guesses_json=excluded.guesses_json, score=excluded.score, max_score=excluded.max_score, updated_at=excluded.updated_at`
        ).bind(user.id, dateStr, game, status, savedJson, score, maxScore, now).run();

        // Archive days record progress but never move streaks.
        const streakEligible = dateStr >= addDays(maxAllowedDate(), -2);
        if ((status === 'won' || status === 'lost') && streakEligible) {
          await bumpUserStreak(env, user.id, game, dateStr, status === 'won');
          // Overall Daily: played = all 7 finished, won = at least 4 of 7 won.
          const rows = await env.DB.prepare(
            `SELECT game_key, status FROM daily_progress WHERE user_id = ? AND puzzle_date = ?`
          ).bind(user.id, dateStr).all<any>();
          const finished = (rows.results || []).filter(
            (r: any) => (DAILY_GAME_KEYS as readonly string[]).includes(r.game_key) && (r.status === 'won' || r.status === 'lost'),
          );
          if (finished.length >= DAILY_GAME_KEYS.length) {
            const wins = finished.filter((r: any) => r.status === 'won').length;
            await bumpUserStreak(env, user.id, 'overall', dateStr, wins >= GAUNTLET_WIN_THRESHOLD);
          }
        }
        return json({ ok: true, streaks: await getUserStreaks(env, user.id, dateStr) });
      }

      // === UNLIMITED MODE (sealed state tokens; never serves today's Daily puzzle) ===
      if (path === '/api/unlimited/new' && method === 'GET') {
        const game = url.searchParams.get('game') || 'frame';
        if (game === 'zoom') return err('Zoomed Hero has been replaced by Box Office Duel.', 410);
        if (!(DAILY_GAME_KEYS as readonly string[]).includes(game)) return err('Unknown game');
        const rawExclude = url.searchParams.get('exclude') || '';
        const secret = await getSigningSecret(env);
        let excludeId = '';
        let previousFrame: RoundState | null = null;
        let excludePairs = new Set<string>();
        if (rawExclude) {
          const decoded = await openState(secret, rawExclude);
          if (decoded && decoded.game === game) {
            if (typeof decoded.id === 'string') excludeId = decoded.id;
            if (game === 'frame' && decoded.mode === 'unlimited') previousFrame = decoded;
            for (const [a, b] of decoded.pairs || []) excludePairs.add([a, b].sort().join('|'));
          }
        }
        // Exclude today's Daily puzzle so Unlimited is never a spoiler/repeat.
        const reqDate = url.searchParams.get('date');
        const dateStr = isSafeDate(reqDate) && reqDate <= maxAllowedDate() ? reqDate : todayUtc();
        const sched = await getScheduleRow(env, dateStr).catch(() => null);
        const dailyTriviaIds: string[] = sched ? JSON.parse(sched.trivia_ids_json) : [];
        const dailyQuoteIds: string[] = sched ? JSON.parse(sched.quote_ids_json) : [];
        const notIn = (ids: string[]) => ids.length ? `AND id NOT IN (${ids.map(() => '?').join(',')})` : '';

        if (game === 'frame') {
          // A weighted maximum heavily favored the few titles with two
          // clean frames, locking most of the catalog out of normal play.
          // Shuffle *titles* uniformly. Seal a compact deck seed, pool
          // fingerprint and cursor so no title repeats until the deck is spent.
          // Today's scheduled title always stays out of Unlimited.
          const [{ results }, extras] = await Promise.all([
            env.DB.prepare(`SELECT * FROM content_movies WHERE active=1 AND id != ? ORDER BY id ASC`)
              .bind(sched?.frame_movie_id || '').all<any>(),
            extraScenes(env),
          ]);
          const rows = (results || []).map(row=>({row,scenes:scenesFor(row,extras)}))
            .filter(entry=>entry.scenes.length >= 2 && entry.scenes.some(scene=>!scene.crop));
          if (!rows.length) return err('No movies available', 404);
          const pool = (await sha256Hex(JSON.stringify(rows.map(entry=>entry.row.id)))).slice(0,24);
          const prior = previousFrame?.frameDeck;
          const continuing = prior && prior.pool === pool && Number.isInteger(prior.index) && prior.index >= 0 && prior.index + 1 < rows.length;
          const frameDeck: FrameDeck = continuing
            ? { ...prior, index: prior.index+1 }
            : {seed:randomId(),pool,index:0,cycle:prior ? (prior.cycle+1)%10000 : 0,avoid:previousFrame?.id,sceneSeed:prior?.sceneSeed || prior?.seed || randomId()};
          const order = seededShuffle(rows,frameDeck.seed);
          if (order.length>1 && order[0].row.id===frameDeck.avoid) [order[0],order[1]]=[order[1],order[0]];
          const {row,scenes} = order[frameDeck.index];
          const sceneSeed = (frameDeck.sceneSeed || frameDeck.seed)+':'+row.id;
          const clean = seededShuffle(scenes.filter(scene=>!scene.crop),sceneSeed);
          const shift = frameDeck.cycle%clean.length;
          const rotatedClean = [...clean.slice(shift),...clean.slice(0,shift)];
          // Use distinct clean scenes before softer hero crops. Up to four
          // clues: starting frame, then unlocks after 2, 4 and 6 wrong guesses.
          const selected = [...rotatedClean,...seededShuffle(scenes.filter(scene=>scene.crop),sceneSeed)].slice(0,4);
          const [stateToken,frame1Proxy] = await Promise.all([
            sealState(secret,{v:1,mode:'unlimited',game,id:row.id,n:randomId(),wrong:0,guessed:[],frameDeck,frameScenes:selected.map(scene=>scene.id)}),
            issueImageUrl(env,secret,selected[0].url,frameVariant(selected[0].brightness)),
          ]);
          return json({puzzleId:stateToken,stateToken,frame1Url:frame1Proxy,maxGuesses:FRAME_MAX_GUESSES,bonusAfterWrong:2,framePoolSize:rows.length,framePoolPosition:frameDeck.index+1,frameCount:selected.length});
        }
        if (game === 'blur') {
          const row = await env.DB.prepare(
            `SELECT * FROM content_characters WHERE active = 1 AND in_blur_pool = 1 AND image_url != '' AND id != ? AND id != ? ORDER BY RANDOM() LIMIT 1`
          ).bind(excludeId, sched?.blur_char_id || '').first<any>();
          if (!row) return err('No characters available', 404);
          const [stateToken, imgProxy] = await Promise.all([
            sealState(secret, { v: 1, mode: 'unlimited', game, id: row.id, n: randomId(), wrong: 0, guessed: [] }),
            issueImageUrl(env, secret, row.image_url, 'blur'),
          ]);
          return json({ puzzleId: stateToken, stateToken, imageUrl: imgProxy, maxGuesses: HERO_PAR_GUESSES, parGuesses: HERO_PAR_GUESSES, teamClue: row.team });
        }
        if (game === 'boxoffice') {
          const dailyPairs = pickBoxOfficePairs(`boxoffice:${dateStr}`);
          for (const [a, b] of dailyPairs) excludePairs.add([a, b].sort().join('|'));
          const pairs = pickBoxOfficePairs(null, excludePairs);
          const stateToken = await sealState(secret, { v: 1, mode: 'unlimited', game, n: randomId(), pairs, index: 0, score: 0, answered: [] });
          return json({ puzzleId: stateToken, stateToken, matchups: boxOfficePayload(pairs), max: BOX_OFFICE_ROUNDS });
        }
        if (game === 'trivia') {
          const tiers: Array<[string, number]> = [['easy', 3], ['medium', 3], ['hard', 3], ['deep', 1]];
          const parts = await Promise.all(tiers.map(([tier, n]) =>
            env.DB.prepare(`SELECT * FROM content_trivia WHERE active = 1 AND tier = ? ${notIn(dailyTriviaIds)} ORDER BY RANDOM() LIMIT ${n}`)
              .bind(tier, ...dailyTriviaIds).all<any>(),
          ));
          const all = parts.flatMap((r) => r.results || []);
          const orders: Record<string, number[]> = {};
          for (const t of all) orders[t.id] = randomOrder(JSON.parse(t.options_json).length);
          const stateToken = await sealState(secret, { v: 1, mode: 'unlimited', game, n: randomId(), ids: all.map((t: any) => t.id), orders, answered: [] });
          return json({
            puzzleId: stateToken, stateToken,
            questions: all.map((t: any) => ({ id: t.id, tier: t.tier, question: t.question, options: permuteOptions(JSON.parse(t.options_json), orders[t.id]), franchise: t.franchise })),
          });
        }
        if (game === 'quote') {
          const rows = await env.DB.prepare(
            `SELECT * FROM content_quotes WHERE active = 1 ${notIn(dailyQuoteIds)} ORDER BY RANDOM() LIMIT 5`
          ).bind(...dailyQuoteIds).all<any>();
          const all = rows.results || [];
          const orders: Record<string, number[]> = {};
          for (const q of all) orders[q.id] = randomOrder(JSON.parse(q.options_json).length);
          const stateToken = await sealState(secret, { v: 1, mode: 'unlimited', game, n: randomId(), ids: all.map((q: any) => q.id), orders, answered: [] });
          return json({
            puzzleId: stateToken, stateToken,
            quotes: all.map((q: any) => ({ id: q.id, prefix: q.prefix, suffix: q.suffix, options: permuteOptions(JSON.parse(q.options_json), orders[q.id]) })),
          });
        }
        if (game === 'connections') {
          const row = await env.DB.prepare(
            `SELECT * FROM content_connections WHERE active = 1 AND id != ? AND id != ? ORDER BY RANDOM() LIMIT 1`
          ).bind(excludeId, sched?.connection_id || '').first<any>();
          if (!row) return err('No connections available', 404);
          const groups: ConnGroup[] = JSON.parse(row.groups_json);
          const stateToken = await sealState(secret, { v: 1, mode: 'unlimited', game, id: row.id, n: randomId(), solvedTiers: [], mistakes: 0, tried: [] });
          return json({ puzzleId: stateToken, stateToken, title: row.title, tiles: seededShuffle(groups.flatMap((g) => g.items), randomId()), maxMistakes: CONN_MAX_MISTAKES });
        }
        if (game === 'timeline') {
          const row = await env.DB.prepare(
            `SELECT * FROM content_timelines WHERE active = 1 AND id != ? AND id != ? ORDER BY RANDOM() LIMIT 1`
          ).bind(excludeId, sched?.timeline_id || '').first<any>();
          if (!row) return err('No timelines available', 404);
          const events: TimelineEvent[] = JSON.parse(row.events_json);
          const nonce = randomId('n');
          const [stateToken, evIds] = await Promise.all([
            sealState(secret, { v: 1, mode: 'unlimited', game, id: row.id, n: nonce, attempts: 0 }),
            makeTimelineEventIds(secret, `unl:${nonce}:${row.id}`, events.length),
          ]);
          return json({
            puzzleId: stateToken, stateToken,
            title: row.title,
            orderMode: row.order_mode === 'release' ? 'release' : 'chronological',
            events: seededShuffle(events.map((ev, i) => ({ id: evIds[i], label: ev.label })), randomId()),
            maxAttempts: TIMELINE_MAX_ATTEMPTS,
          });
        }
        return err('Unknown game');
      }

      if (path === '/api/unlimited/guess' && method === 'POST') {
        const body = await readBody<any>(request);
        if (!body) return err('Invalid request body.', 400);
        const secret = await getSigningSecret(env);
        return handleGuess(env, secret, 'unlimited', null, null, body);
      }

      // === BONUS GAMES (Who Said It? / Emoji Plot / Casting Call) ===
      if (path === '/api/bonus/new' && method === 'GET') {
        const game = url.searchParams.get('game') || 'whosaid';
        const secret = await getSigningSecret(env);
        const rawExclude = url.searchParams.get('exclude') || '';
        let excludeIds = new Set<string>();
        if (rawExclude) {
          const decoded = await openState(secret, rawExclude);
          if (decoded && decoded.game === game) excludeIds = new Set(decoded.ids || []);
        }
        const pickDistractors = (pool: string[], correct: string, n: number) => {
          const uniq = [...new Set(pool.filter((x) => x && x !== correct))].sort(() => Math.random() - 0.5);
          return uniq.slice(0, n);
        };

        if (game === 'whosaid') {
          const rows = await env.DB.prepare(`SELECT * FROM content_quotes WHERE active = 1 ORDER BY RANDOM() LIMIT 40`).all<any>();
          const all = rows.results || [];
          const names = all.map((q: any) => q.character_name);
          const picked = all.filter((q: any) => !excludeIds.has(q.id)).slice(0, 5);
          const items = picked.map((q: any) => {
            const opts = [q.character_name, ...pickDistractors(names, q.character_name, 3)];
            return { id: q.id, quote: `${q.prefix} ${q.missing_phrase}${q.suffix ? ' ' + q.suffix : ''}`, optionsRaw: opts };
          });
          const orders: Record<string, number[]> = {};
          for (const it of items) orders[it.id] = randomOrder(it.optionsRaw.length);
          const stateToken = await sealState(secret, { v: 1, mode: 'bonus', game, n: randomId(), ids: items.map((i: any) => i.id), orders, answered: [] });
          return json({ puzzleId: stateToken, stateToken, items: items.map((it: any) => ({ id: it.id, prompt: it.quote, options: permuteOptions(it.optionsRaw, orders[it.id]) })) });
        }
        if (game === 'emoji') {
          const pool = EMOJI_PLOTS.filter((e) => !excludeIds.has(e.id)).sort(() => Math.random() - 0.5);
          const picked = pool.slice(0, 5);
          const titles = EMOJI_PLOTS.map((e) => e.title);
          const items = picked.map((e) => ({ id: e.id, prompt: e.emojis, optionsRaw: [e.title, ...pickDistractors(titles, e.title, 3)] }));
          const orders: Record<string, number[]> = {};
          for (const it of items) orders[it.id] = randomOrder(it.optionsRaw.length);
          const stateToken = await sealState(secret, { v: 1, mode: 'bonus', game, n: randomId(), ids: items.map((i) => i.id), orders, answered: [] });
          return json({ puzzleId: stateToken, stateToken, items: items.map((it) => ({ id: it.id, prompt: it.prompt, options: permuteOptions(it.optionsRaw, orders[it.id]) })) });
        }
        if (game === 'casting') {
          const rows = await env.DB.prepare(`SELECT * FROM content_characters WHERE active = 1 ORDER BY RANDOM() LIMIT 40`).all<any>();
          const all = (rows.results || []).filter((c: any) => c.actor);
          const actors = all.map((c: any) => c.actor);
          const picked = all.filter((c: any) => !excludeIds.has(c.id)).slice(0, 5);
          const items = picked.map((c: any) => ({
            id: c.id,
            prompt: `Who plays ${c.name}?`,
            sub: c.team,
            optionsRaw: [c.actor, ...pickDistractors(actors, c.actor, 3)],
          }));
          const orders: Record<string, number[]> = {};
          for (const it of items) orders[it.id] = randomOrder(it.optionsRaw.length);
          const stateToken = await sealState(secret, { v: 1, mode: 'bonus', game, n: randomId(), ids: items.map((i: any) => i.id), orders, answered: [] });
          return json({ puzzleId: stateToken, stateToken, items: items.map((it: any) => ({ id: it.id, prompt: it.prompt, sub: it.sub, options: permuteOptions(it.optionsRaw, orders[it.id]) })) });
        }
        return err('Unknown bonus game');
      }

      if (path === '/api/bonus/guess' && method === 'POST') {
        const body = await readBody<any>(request);
        if (!body) return err('Invalid request body.', 400);
        const game = String(body.game || '');
        if (!['whosaid', 'emoji', 'casting'].includes(game)) return err('Unknown bonus game');
        const secret = await getSigningSecret(env);
        const state = await openState(secret, body.stateToken || body.puzzleId);
        if (!state || state.mode !== 'bonus' || state.game !== game) return err('Invalid or expired round token.', 400);
        if (state.finished) return err('This round is already finished.', 409);
        const itemId = String(body.itemId || '');
        if (!(state.ids || []).includes(itemId)) return err('That item is not part of this round.', 400);
        if ((state.answered || []).includes(itemId)) return err('You already answered that one.', 409);
        if (!isValidOptionIndex(body.optionIndex, 4)) return err('Pick one of the listed answers.', 400);
        const order = state.orders?.[itemId] || [0, 1, 2, 3];
        const correct = order[body.optionIndex] === 0;
        const correctIndex = order.indexOf(0);
        let detail = '';
        if (game === 'whosaid') {
          const q = await env.DB.prepare(`SELECT character_name, source_title, year FROM content_quotes WHERE id = ?`).bind(itemId).first<any>();
          detail = q ? `${q.character_name} — ${q.source_title} (${q.year})` : '';
        } else if (game === 'emoji') {
          const e = EMOJI_PLOTS.find((x) => x.id === itemId);
          detail = e ? `${e.title} (${e.year})` : '';
        } else {
          const c = await env.DB.prepare(`SELECT name, actor FROM content_characters WHERE id = ?`).bind(itemId).first<any>();
          detail = c ? `${c.name} is played by ${c.actor}` : '';
        }
        const answered = [...(state.answered || []), itemId];
        const finished = answered.length >= (state.ids || []).length;
        const stateToken = await sealState(secret, { ...state, answered, finished });
        return json({ correct, correctIndex, detail, finished, stateToken });
      }

      // === TOP BRAG CHATBOX ===
      if (path === '/api/chat' && method === 'GET') {
        const res = await env.DB.prepare(
          `SELECT id, user_id, display_name, is_brag, brag_summary_json, message, puzzle_date, created_at FROM chat_messages ORDER BY created_at DESC LIMIT 60`
        ).all<any>();
        const rows = (res.results || []).reverse().map((r: any) => ({
          id: r.id,
          displayName: r.display_name,
          isGuest: !r.user_id,
          isBrag: Boolean(r.is_brag),
          bragSummary: r.brag_summary_json ? JSON.parse(r.brag_summary_json) : null,
          message: r.message,
          puzzleDate: r.puzzle_date,
          createdAt: r.created_at,
        }));
        return json({ messages: rows });
      }

      if (path === '/api/chat' && method === 'POST') {
        const rl = await checkRateLimit(env, 'chat', ip, 10, 60);
        if (!rl.allowed) return err('Slow down! Too many messages. Try again in a moment.', 429, undefined, { 'Retry-After': String(rl.retryAfter) });

        const user = await getCurrentUser(request, env);
        const body = await readBody<{ message?: string; displayName?: string; isBrag?: boolean; bragSummary?: Record<string, unknown>; puzzleDate?: string }>(request);
        const message = String(body?.message || '').trim().slice(0, 420);
        if (!message) return err('Message cannot be empty');

        let displayName: string;
        if (user) {
          displayName = user.username;
        } else {
          displayName = String(body?.displayName || '').trim().slice(0, 24) || 'Guest Avenger';
          const taken = await env.DB.prepare(
            `SELECT id FROM users WHERE username = ? COLLATE NOCASE`
          ).bind(displayName).first();
          if (taken) {
            return err('That name belongs to a registered player. Please sign in or choose another alias.', 403);
          }
        }

        const isBrag = body?.isBrag ? 1 : 0;
        const puzzleDate = isSafeDate(body?.puzzleDate) ? body.puzzleDate : todayUtc();
        const id = randomId('msg');
        const now = new Date().toISOString();
        const summaryJson = body?.bragSummary ? JSON.stringify(body.bragSummary) : null;
        await env.DB.prepare(
          `INSERT INTO chat_messages (id, user_id, display_name, is_brag, brag_summary_json, message, puzzle_date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(id, user?.id || null, displayName, isBrag, summaryJson, message, puzzleDate, now).run();

        return json({
          message: { id, displayName, isGuest: !user, isBrag: Boolean(isBrag), bragSummary: body?.bragSummary || null, message, puzzleDate, createdAt: now },
        }, 201);
      }

      // === ADMIN STATUS & FIRST-TIME SETUP ===
      if (path === '/api/admin/status' && method === 'GET') {
        const adminCount = await env.DB.prepare(`SELECT COUNT(*) as c FROM users WHERE role = 'admin'`).first<{ c: number }>();
        const user = await getCurrentUser(request, env);
        return json({
          needsSetup: (adminCount?.c || 0) === 0,
          isAdmin: user?.role === 'admin',
          user: user ? toPublicUser(user) : null,
        });
      }

      if (path === '/api/admin/setup' && method === 'POST') {
        const rl = await checkRateLimit(env, 'admin_setup', ip, 10, 900);
        if (!rl.allowed) return err('Too many setup attempts. Please wait.', 429, undefined, { 'Retry-After': String(rl.retryAfter) });

        const adminCount = await env.DB.prepare(`SELECT COUNT(*) as c FROM users WHERE role = 'admin'`).first<{ c: number }>();
        if ((adminCount?.c || 0) > 0) {
          return err('Admin account has already been claimed. Please sign in.', 403);
        }
        const body = await readBody<{ username?: string; password?: string }>(request);
        const username = (body?.username || '').trim();
        const password = body?.password || '';
        if (!/^[a-zA-Z0-9_.-]{3,24}$/.test(username)) {
          return err('Admin username must be 3–24 characters');
        }
        if (password.length < 8 || password.length > 128) {
          return err('Admin password must be at least 8 characters');
        }
        const existing = await env.DB.prepare(`SELECT id FROM users WHERE username = ?`).bind(username).first();
        if (existing) return err('That username is already taken', 409);

        const { hash, salt } = await hashPassword(password);
        const userId = randomId('adm');
        const now = new Date().toISOString();
        const res = await env.DB.prepare(
          `INSERT INTO users (id, username, password_hash, password_salt, role, created_at)
           SELECT ?, ?, ?, ?, 'admin', ?
           WHERE NOT EXISTS (SELECT 1 FROM users WHERE role = 'admin')`
        ).bind(userId, username, hash, salt, now).run();
        if (!res.meta.changes) {
          return err('Admin account has already been claimed.', 403);
        }
        const token = await createSession(env, userId);
        return json(
          { ok: true, user: { id: userId, username, role: 'admin', created_at: now } },
          201,
          { 'Set-Cookie': makeSessionCookie(token, isHttps) }
        );
      }

      if (path === '/api/admin/login' && method === 'POST') {
        const rl = await checkRateLimit(env, 'admin_login', ip, 15, 900);
        if (!rl.allowed) return err('Too many login attempts. Please wait.', 429, undefined, { 'Retry-After': String(rl.retryAfter) });

        const body = await readBody<{ username?: string; password?: string }>(request);
        const username = (body?.username || '').trim();
        const password = body?.password || '';
        const user = await env.DB.prepare(`SELECT * FROM users WHERE username = ?`).bind(username).first<UserRow>();
        if (!user || user.role !== 'admin' || !(await verifyPassword(password, user.password_hash, user.password_salt))) {
          return err('Invalid admin credentials', 401);
        }
        const token = await createSession(env, user.id);
        return json({ ok: true, user: toPublicUser(user) }, 200, { 'Set-Cookie': makeSessionCookie(token, isHttps) });
      }

      // === PROTECTED ADMIN ROUTES ===
      if (path.startsWith('/api/admin/')) {
        const admin = await requireAdmin(request, env);
        if (admin instanceof Response) return admin;

        if (path === '/api/admin/overview' && method === 'GET') {
          const [users, chats, plays, movies, chars, trivia, quotes, conns, tls, sched, overrides] = await Promise.all([
            env.DB.prepare('SELECT COUNT(*) as c FROM users').first<{ c: number }>(),
            env.DB.prepare('SELECT COUNT(*) as c FROM chat_messages').first<{ c: number }>(),
            env.DB.prepare('SELECT COUNT(*) as c FROM daily_progress').first<{ c: number }>(),
            env.DB.prepare('SELECT COUNT(*) as c FROM content_movies').first<{ c: number }>(),
            env.DB.prepare('SELECT COUNT(*) as c FROM content_characters').first<{ c: number }>(),
            env.DB.prepare('SELECT COUNT(*) as c FROM content_trivia').first<{ c: number }>(),
            env.DB.prepare('SELECT COUNT(*) as c FROM content_quotes').first<{ c: number }>(),
            env.DB.prepare('SELECT COUNT(*) as c FROM content_connections').first<{ c: number }>(),
            env.DB.prepare('SELECT COUNT(*) as c FROM content_timelines').first<{ c: number }>(),
            env.DB.prepare('SELECT COUNT(*) as c, MIN(puzzle_date) as minD, MAX(puzzle_date) as maxD FROM daily_schedule').first<{ c: number; minD: string; maxD: string }>(),
            env.DB.prepare('SELECT COUNT(*) as c FROM daily_schedule WHERE is_override = 1').first<{ c: number }>(),
          ]);
          return json({
            users: users?.c || 0,
            chatMessages: chats?.c || 0,
            dailyPlays: plays?.c || 0,
            movies: movies?.c || 0,
            characters: chars?.c || 0,
            trivia: trivia?.c || 0,
            quotes: quotes?.c || 0,
            connections: conns?.c || 0,
            timelines: tls?.c || 0,
            scheduleDays: sched?.c || 0,
            scheduleStart: sched?.minD || SCHEDULE_START,
            scheduleEnd: sched?.maxD || '',
            overrides: overrides?.c || 0,
          });
        }

        if (path === '/api/admin/daily' && method === 'GET') {
          const reqDate = url.searchParams.get('date');
          const dateStr = isSafeDate(reqDate) ? reqDate : todayUtc();
          const full = await buildDailyPayload(env, dateStr, true);
          if (!full) return err('Date not found', 404);
          return json(full);
        }

        const dailyMatch = path.match(/^\/api\/admin\/daily\/(\d{4}-\d{2}-\d{2})$/);
        if (dailyMatch && method === 'PUT') {
          const dateStr = dailyMatch[1];
          const body = await readBody<any>(request);
          const existing = await env.DB.prepare(`SELECT * FROM daily_schedule WHERE puzzle_date = ?`).bind(dateStr).first<any>();
          if (!existing) return err('Date outside schedule range', 404);
          const now = new Date().toISOString();
          await env.DB.prepare(
            `UPDATE daily_schedule SET
              frame_movie_id = ?, blur_char_id = ?, zoom_char_id = ?,
              trivia_ids_json = ?, quote_ids_json = ?, connection_id = ?, timeline_id = ?,
              is_override = 1, updated_at = ?
             WHERE puzzle_date = ?`
          ).bind(
            body?.frameMovieId || existing.frame_movie_id,
            body?.blurCharId || existing.blur_char_id,
            existing.zoom_char_id, // legacy column preserved; Zoomed Hero was replaced by Box Office Duel
            Array.isArray(body?.triviaIds) && body.triviaIds.length === 10 ? JSON.stringify(body.triviaIds) : existing.trivia_ids_json,
            Array.isArray(body?.quoteIds) && body.quoteIds.length >= 1 ? JSON.stringify(body.quoteIds) : existing.quote_ids_json,
            body?.connectionId || existing.connection_id,
            body?.timelineId || existing.timeline_id,
            now,
            dateStr
          ).run();
          return json({ ok: true, daily: await buildDailyPayload(env, dateStr, true) });
        }

        // MOVIES CRUD
        if (path === '/api/admin/movies' && method === 'GET') {
          const res = await env.DB.prepare(`SELECT * FROM content_movies ORDER BY year ASC, title ASC`).all();
          return json({ items: res.results || [] });
        }
        if (path === '/api/admin/movies' && method === 'POST') {
          const b = await readBody<any>(request);
          if (!b?.title || !isSafeUrl(b?.frame1Url) || !isSafeUrl(b?.frame2Url)) return err('Title and two valid image URLs required');
          const id = b.id?.trim() || randomId('mov');
          await env.DB.prepare(
            `INSERT OR REPLACE INTO content_movies (id, title, year, media_type, phase, frame1_url, frame1_hint, frame2_url, frame2_hint, active, frame1_contains_title_character, frame2_contains_title_character, frame1_brightness, frame2_brightness, curation_note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`
          ).bind(id, String(b.title).trim(), Number(b.year) || 2025, b.mediaType === 'show' ? 'show' : 'movie', String(b.phase || 'MCU'), b.frame1Url.trim(), String(b.frame1Hint || ''), b.frame2Url.trim(), String(b.frame2Hint || ''),
            b.frame1ContainsTitleCharacter ? 1 : 0, b.frame2ContainsTitleCharacter ? 1 : 0,
            Number.isFinite(Number(b.frame1Brightness)) ? Number(b.frame1Brightness) : null,
            Number.isFinite(Number(b.frame2Brightness)) ? Number(b.frame2Brightness) : null,
            String(b.curationNote || '')).run();
          return json({ ok: true, id }, 201);
        }
        const movMatch = path.match(/^\/api\/admin\/movies\/([^/]+)$/);
        if (movMatch && method === 'PUT') {
          const b = await readBody<any>(request);
          if (!b?.title || !isSafeUrl(b?.frame1Url) || !isSafeUrl(b?.frame2Url)) return err('Valid title and image URLs required');
          await env.DB.prepare(
            `UPDATE content_movies SET title=?, year=?, media_type=?, phase=?, frame1_url=?, frame1_hint=?, frame2_url=?, frame2_hint=?, active=?, frame1_contains_title_character=?, frame2_contains_title_character=?, frame1_brightness=?, frame2_brightness=?, curation_note=? WHERE id=?`
          ).bind(String(b.title).trim(), Number(b.year) || 2025, b.mediaType === 'show' ? 'show' : 'movie', String(b.phase || 'MCU'), b.frame1Url.trim(), String(b.frame1Hint || ''), b.frame2Url.trim(), String(b.frame2Hint || ''), b.active === false ? 0 : 1,
            b.frame1ContainsTitleCharacter ? 1 : 0, b.frame2ContainsTitleCharacter ? 1 : 0,
            Number.isFinite(Number(b.frame1Brightness)) ? Number(b.frame1Brightness) : null,
            Number.isFinite(Number(b.frame2Brightness)) ? Number(b.frame2Brightness) : null,
            String(b.curationNote || ''), movMatch[1]).run();
          return json({ ok: true });
        }
        if (movMatch && method === 'DELETE') {
          const refs = await findScheduleReferences(env, 'movie', movMatch[1]);
          if (refs.length > 0) return scheduleConflict('movie/show', refs);
          await env.DB.prepare(`DELETE FROM content_movies WHERE id = ?`).bind(movMatch[1]).run();
          return json({ ok: true });
        }

        // CHARACTERS CRUD
        if (path === '/api/admin/characters' && method === 'GET') {
          const res = await env.DB.prepare(`SELECT * FROM content_characters ORDER BY name ASC`).all();
          return json({ items: res.results || [] });
        }
        if (path === '/api/admin/characters' && method === 'POST') {
          const b = await readBody<any>(request);
          const inBlurPool = b?.inBlurPool === false ? 0 : 1;
          if (!b?.name || (inBlurPool === 1 && !isSafeUrl(b?.imageUrl))) return err('Name required; blur-pool characters also need a valid image URL');
          const id = b.id?.trim() || randomId('chr');
          await env.DB.prepare(
            `INSERT OR REPLACE INTO content_characters (id, name, actor, team, image_url, focal_x, focal_y, hint, active, aliases, in_blur_pool) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
          ).bind(id, String(b.name).trim(), String(b.actor || ''), String(b.team || 'MCU'), String(b.imageUrl || '').trim(), Number(b.focalX ?? 50), Number(b.focalY ?? 28), String(b.hint || ''), String(b.aliases || ''), inBlurPool).run();
          return json({ ok: true, id }, 201);
        }
        const chrMatch = path.match(/^\/api\/admin\/characters\/([^/]+)$/);
        if (chrMatch && method === 'DELETE') {
          const refs = await findScheduleReferences(env, 'character', chrMatch[1]);
          if (refs.length > 0) return scheduleConflict('character', refs);
          await env.DB.prepare(`DELETE FROM content_characters WHERE id = ?`).bind(chrMatch[1]).run();
          return json({ ok: true });
        }

        // TRIVIA CRUD
        if (path === '/api/admin/trivia' && method === 'GET') {
          const res = await env.DB.prepare(`SELECT * FROM content_trivia ORDER BY tier ASC, id ASC`).all<any>();
          return json({ items: (res.results || []).map((r) => ({ ...r, options: JSON.parse(r.options_json) })) });
        }
        if (path === '/api/admin/trivia' && method === 'POST') {
          const b = await readBody<any>(request);
          if (!b?.question || !Array.isArray(b?.options) || b.options.length !== 4) return err('Question and 4 options required');
          if (!isValidOptionIndex(b.correctIndex, 4)) return err('Correct answer must be one of the 4 options');
          if (new Set(b.options.map((o: unknown) => String(o).trim().toLowerCase())).size !== 4) return err('Options must all be different');
          const tier = ['easy', 'medium', 'hard', 'deep'].includes(b.tier) ? b.tier : 'medium';
          const id = b.id?.trim() || randomId('trv');
          await env.DB.prepare(
            `INSERT OR REPLACE INTO content_trivia (id, tier, question, options_json, correct_index, explanation, franchise, active) VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
          ).bind(id, tier, String(b.question).trim(), JSON.stringify(b.options.map(String)), b.correctIndex, String(b.explanation || ''), String(b.franchise || 'MCU')).run();
          return json({ ok: true, id }, 201);
        }
        const trvMatch = path.match(/^\/api\/admin\/trivia\/([^/]+)$/);
        if (trvMatch && method === 'DELETE') {
          const refs = await findScheduleReferences(env, 'trivia', trvMatch[1]);
          if (refs.length > 0) return scheduleConflict('trivia question', refs);
          await env.DB.prepare(`DELETE FROM content_trivia WHERE id = ?`).bind(trvMatch[1]).run();
          return json({ ok: true });
        }

        // QUOTES CRUD
        if (path === '/api/admin/quotes' && method === 'GET') {
          const res = await env.DB.prepare(`SELECT * FROM content_quotes ORDER BY id ASC`).all<any>();
          return json({ items: (res.results || []).map((r) => ({ ...r, options: JSON.parse(r.options_json) })) });
        }
        if (path === '/api/admin/quotes' && method === 'POST') {
          const b = await readBody<any>(request);
          if (!b?.prefix || !b?.missingPhrase || !Array.isArray(b?.options) || b.options.length !== 4) return err('Prefix, missing phrase, and 4 options required');
          if (!isValidOptionIndex(b.correctIndex, 4)) return err('Correct answer must be one of the 4 options');
          if (String(b.options[b.correctIndex]).trim().toLowerCase() !== String(b.missingPhrase).trim().toLowerCase()) return err('The correct option must match the missing phrase');
          const id = b.id?.trim() || randomId('qte');
          await env.DB.prepare(
            `INSERT OR REPLACE INTO content_quotes (id, prefix, missing_phrase, suffix, options_json, correct_index, character_name, source_title, year, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
          ).bind(id, String(b.prefix).trim(), String(b.missingPhrase).trim(), String(b.suffix || ''), JSON.stringify(b.options.map(String)), b.correctIndex, String(b.characterName || ''), String(b.sourceTitle || ''), Number(b.year) || 2019).run();
          return json({ ok: true, id }, 201);
        }
        const qteMatch = path.match(/^\/api\/admin\/quotes\/([^/]+)$/);
        if (qteMatch && method === 'DELETE') {
          const refs = await findScheduleReferences(env, 'quote', qteMatch[1]);
          if (refs.length > 0) return scheduleConflict('quote', refs);
          await env.DB.prepare(`DELETE FROM content_quotes WHERE id = ?`).bind(qteMatch[1]).run();
          return json({ ok: true });
        }

        // CONNECTIONS CRUD
        if (path === '/api/admin/connections' && method === 'GET') {
          const res = await env.DB.prepare(`SELECT * FROM content_connections ORDER BY id ASC`).all<any>();
          return json({ items: (res.results || []).map((r) => ({ id: r.id, title: r.title, groups: JSON.parse(r.groups_json), active: r.active })) });
        }
        if (path === '/api/admin/connections' && method === 'POST') {
          const b = await readBody<any>(request);
          if (!b?.title || !Array.isArray(b?.groups) || b.groups.length !== 4) return err('Title and 4 groups required');
          {
            const tiers = new Set<string>(); const items = new Set<string>();
            for (const g of b.groups) {
              if (!g?.category || !['yellow', 'green', 'blue', 'purple'].includes(g.tier) || tiers.has(g.tier)) return err('Each group needs a category and a unique tier (yellow/green/blue/purple)');
              tiers.add(g.tier);
              if (!Array.isArray(g.items) || g.items.length !== 4) return err('Each group needs exactly 4 items');
              for (const it of g.items) {
                const k = String(it).trim().toLowerCase();
                if (!k || items.has(k)) return err('Tiles must be non-empty and unique across the board — no overlapping membership');
                items.add(k);
              }
            }
          }
          const id = b.id?.trim() || randomId('con');
          await env.DB.prepare(
            `INSERT OR REPLACE INTO content_connections (id, title, groups_json, active) VALUES (?, ?, ?, 1)`
          ).bind(id, String(b.title).trim(), JSON.stringify(b.groups)).run();
          return json({ ok: true, id }, 201);
        }
        const conMatch = path.match(/^\/api\/admin\/connections\/([^/]+)$/);
        if (conMatch && method === 'DELETE') {
          const refs = await findScheduleReferences(env, 'connection', conMatch[1]);
          if (refs.length > 0) return scheduleConflict('connections board', refs);
          await env.DB.prepare(`DELETE FROM content_connections WHERE id = ?`).bind(conMatch[1]).run();
          return json({ ok: true });
        }

        // TIMELINES CRUD
        if (path === '/api/admin/timelines' && method === 'GET') {
          const res = await env.DB.prepare(`SELECT * FROM content_timelines ORDER BY id ASC`).all<any>();
          return json({ items: (res.results || []).map((r) => ({ id: r.id, title: r.title, orderMode: r.order_mode === 'release' ? 'release' : 'chronological', events: JSON.parse(r.events_json), active: r.active })) });
        }
        if (path === '/api/admin/timelines' && method === 'POST') {
          const b = await readBody<any>(request);
          if (!b?.title || !Array.isArray(b?.events) || b.events.length !== 5) return err('Title and 5 chronological events required');
          const id = b.id?.trim() || randomId('tml');
          const orderMode = b.orderMode === 'release' ? 'release' : 'chronological';
          await env.DB.prepare(
            `INSERT OR REPLACE INTO content_timelines (id, title, events_json, order_mode, active) VALUES (?, ?, ?, ?, 1)`
          ).bind(id, String(b.title).trim(), JSON.stringify(b.events), orderMode).run();
          return json({ ok: true, id }, 201);
        }
        const tmlMatch = path.match(/^\/api\/admin\/timelines\/([^/]+)$/);
        if (tmlMatch && method === 'DELETE') {
          const refs = await findScheduleReferences(env, 'timeline', tmlMatch[1]);
          if (refs.length > 0) return scheduleConflict('timeline', refs);
          await env.DB.prepare(`DELETE FROM content_timelines WHERE id = ?`).bind(tmlMatch[1]).run();
          return json({ ok: true });
        }

        // CHAT MODERATION
        if (path === '/api/admin/chat' && method === 'GET') {
          const res = await env.DB.prepare(`SELECT * FROM chat_messages ORDER BY created_at DESC LIMIT 100`).all<any>();
          return json({ items: res.results || [] });
        }
        const chatDelMatch = path.match(/^\/api\/admin\/chat\/([^/]+)$/);
        if (chatDelMatch && method === 'DELETE') {
          await env.DB.prepare(`DELETE FROM chat_messages WHERE id = ?`).bind(chatDelMatch[1]).run();
          return json({ ok: true });
        }

        // USERS
        if (path === '/api/admin/users' && method === 'GET') {
          const res = await env.DB.prepare(
            `SELECT u.id, u.username, u.role, u.created_at,
                    COALESCE((SELECT best_streak FROM user_streaks s WHERE s.user_id = u.id AND s.game_key = 'overall'), 0) as best_streak,
                    COALESCE((SELECT COUNT(*) FROM daily_progress p WHERE p.user_id = u.id), 0) as total_plays
             FROM users u ORDER BY u.created_at DESC`
          ).all();
          return json({ items: res.results || [] });
        }
        const usrDelMatch = path.match(/^\/api\/admin\/users\/([^/]+)$/);
        if (usrDelMatch && method === 'DELETE') {
          if (usrDelMatch[1] === admin.id) return err('Cannot delete your own admin account');
          await env.DB.prepare(`DELETE FROM users WHERE id = ?`).bind(usrDelMatch[1]).run();
          return json({ ok: true });
        }
      }

      // Direct admin chat delete shortcut
      const directChatDel = path.match(/^\/api\/chat\/([^/]+)$/);
      if (directChatDel && method === 'DELETE') {
        const admin = await requireAdmin(request, env);
        if (admin instanceof Response) return admin;
        await env.DB.prepare(`DELETE FROM chat_messages WHERE id = ?`).bind(directChatDel[1]).run();
        return json({ ok: true });
      }

      return err('API endpoint not found', 404);
    } catch (e: any) {
      console.error('Worker error:', e);
      return err(e?.message || 'Internal server error', 500);
    }
  },
};
