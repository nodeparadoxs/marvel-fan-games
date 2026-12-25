import type { Env, UserRow, PublicUser, StreakRow, ConnGroup, TimelineEvent } from './types';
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
const HERO_MAX_GUESSES = 6;
const CONN_MAX_MISTAKES = 4;
const TIMELINE_MAX_ATTEMPTS = 4;

const ALL_GAME_KEYS = ['frame', 'blur', 'zoom', 'trivia', 'quote', 'connections', 'timeline', 'overall'] as const;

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

async function issueImageUrl(env: Env, secret: string, sourceUrl: string): Promise<string> {
  const token = (await hmacHex(secret, 'img:' + sourceUrl)).slice(0, 28);
  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT OR IGNORE INTO image_proxy_tokens (token, source_url, updated_at) VALUES (?, ?, ?)`
  ).bind(token, sourceUrl, now).run();
  return `/api/img/${token}`;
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

  const [movie, blurChar, zoomChar, conn, timeline, triviaRes, quotesRes] = await Promise.all([
    env.DB.prepare(`SELECT * FROM content_movies WHERE id = ?`).bind(sched.frame_movie_id).first<any>(),
    env.DB.prepare(`SELECT * FROM content_characters WHERE id = ?`).bind(sched.blur_char_id).first<any>(),
    env.DB.prepare(`SELECT * FROM content_characters WHERE id = ?`).bind(sched.zoom_char_id).first<any>(),
    env.DB.prepare(`SELECT * FROM content_connections WHERE id = ?`).bind(sched.connection_id).first<any>(),
    env.DB.prepare(`SELECT * FROM content_timelines WHERE id = ?`).bind(sched.timeline_id).first<any>(),
    env.DB.prepare(`SELECT * FROM content_trivia WHERE id IN (${triviaIds.map(() => '?').join(',')})`).bind(...triviaIds).all<any>(),
    env.DB.prepare(`SELECT * FROM content_quotes WHERE id IN (${quoteIds.map(() => '?').join(',')})`).bind(...quoteIds).all<any>(),
  ]);

  const [frame1Proxy, frame2Proxy, blurProxy, zoomProxy] = await Promise.all([
    movie && !includeAnswers ? issueImageUrl(env, secret, movie.frame1_url) : Promise.resolve(movie?.frame1_url || ''),
    movie && includeAnswers ? Promise.resolve(movie.frame2_url) : Promise.resolve(''),
    blurChar && !includeAnswers ? issueImageUrl(env, secret, blurChar.image_url) : Promise.resolve(blurChar?.image_url || ''),
    zoomChar && !includeAnswers ? issueImageUrl(env, secret, zoomChar.image_url) : Promise.resolve(zoomChar?.image_url || ''),
  ]);

  const triviaMap = new Map((triviaRes.results || []).map((t: any) => [t.id, t]));
  const orderedTrivia = triviaIds.map((id) => triviaMap.get(id)).filter(Boolean);

  const quoteMap = new Map((quotesRes.results || []).map((q: any) => [q.id, q]));
  const orderedQuotes = quoteIds.map((id) => quoteMap.get(id)).filter(Boolean);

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

  return {
    date: dateStr,
    dayNumber: sched.day_number,
    isOverride: Boolean(sched.is_override),
    frame: movie ? {
      frame1Url: frame1Proxy,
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
      maxGuesses: HERO_MAX_GUESSES,
      ...(includeAnswers ? { charId: blurChar.id, name: blurChar.name, actor: blurChar.actor, team: blurChar.team, hint: blurChar.hint } : {}),
    } : null,
    zoom: zoomChar ? {
      imageUrl: zoomProxy,
      focalX: zoomChar.focal_x,
      focalY: zoomChar.focal_y,
      maxGuesses: HERO_MAX_GUESSES,
      ...(includeAnswers ? { charId: zoomChar.id, name: zoomChar.name, actor: zoomChar.actor, team: zoomChar.team, hint: zoomChar.hint } : {}),
    } : null,
    trivia: orderedTrivia.map((t: any) => ({
      id: t.id,
      tier: t.tier,
      question: t.question,
      options: JSON.parse(t.options_json),
      franchise: t.franchise,
      ...(includeAnswers ? { correctIndex: t.correct_index, explanation: t.explanation } : {}),
    })),
    quotes: orderedQuotes.map((q: any) => ({
      id: q.id,
      prefix: q.prefix,
      suffix: q.suffix,
      options: JSON.parse(q.options_json),
      ...(includeAnswers ? {
        missingPhrase: q.missing_phrase,
        correctIndex: q.correct_index,
        characterName: q.character_name,
        sourceTitle: q.source_title,
        year: q.year,
      } : {}),
    })),
    connections: conn ? {
      id: conn.id,
      title: conn.title,
      tiles: allTiles,
      maxMistakes: CONN_MAX_MISTAKES,
      ...(includeAnswers ? { groups: connGroups } : {}),
    } : null,
    timeline: timeline ? {
      id: timeline.id,
      title: timeline.title,
      orderMode: timeline.order_mode === 'release' ? 'release' : 'chronological',
      events: shuffledEvents,
      maxAttempts: TIMELINE_MAX_ATTEMPTS,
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
    const res = await env.DB.prepare(`SELECT puzzle_date FROM daily_schedule WHERE blur_char_id = ? OR zoom_char_id = ? ORDER BY puzzle_date ASC`).bind(id, id).all<{ puzzle_date: string }>();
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

async function serveReleasedFrontend(request: Request, path: string): Promise<Response | null> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return null;
  let sourcePath: string | null = null;
  let contentType = 'text/html; charset=utf-8';
  if (path === '/assets/index-BPyQPkz8.js') {
    sourcePath = '/assets/index-BPyQPkz8.js';
    contentType = 'text/javascript; charset=utf-8';
  } else if (path === '/assets/index-CNSQjyxQ.css') {
    sourcePath = '/assets/index-CNSQjyxQ.css';
    contentType = 'text/css; charset=utf-8';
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
      // Real robots.txt disallowing /admin and /api/
      if (path === '/robots.txt') {
        return new Response('User-agent: *\nDisallow: /admin\nDisallow: /api/\n', {
          status: 200,
          headers: {
            'Content-Type': 'text/plain; charset=utf-8',
            'Cache-Control': 'public, max-age=3600',
            ...SECURITY_HEADERS,
          },
        });
      }

      // Non-API requests -> Static Assets (with SPA fallback) + security headers
      if (!path.startsWith('/api/')) {
        const released = await serveReleasedFrontend(request, path);
        if (released) return withSecurityHeaders(released);
        const assetRes = await env.ASSETS.fetch(request);
        return withSecurityHeaders(assetRes);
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
          `SELECT source_url FROM image_proxy_tokens WHERE token = ?`
        ).bind(token).first<{ source_url: string }>();
        if (!row || !isSafeUrl(row.source_url)) {
          return err('Image not found', 404);
        }

        const fetchImg = async (withReferer: boolean) => {
          const srcUrl = new URL(row.source_url);
          const headers: Record<string, string> = {
            'User-Agent': 'Mozilla/5.0 (compatible; AssembleDailyBot/1.0)',
            'Accept': 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
          };
          if (withReferer) headers['Referer'] = srcUrl.origin + '/';
          return fetch(row.source_url, { headers, cf: { cacheTtl: 86400, cacheEverything: true } } as RequestInit);
        };

        let upstream = await fetchImg(false);
        if (!upstream.ok && (upstream.status === 403 || upstream.status === 401)) {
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
          },
        });
      }

      // === CATALOG ===
      if (path === '/api/catalog' && method === 'GET') {
        const [movies, characters, metaRes] = await Promise.all([
          env.DB.prepare(`SELECT id, title, year, media_type, phase FROM content_movies WHERE active = 1 ORDER BY title ASC`).all<any>(),
          env.DB.prepare(`SELECT id, name, actor, team FROM content_characters WHERE active = 1 ORDER BY name ASC`).all<any>(),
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

      // === DAILY GUESS VERIFICATION ===
      if (path === '/api/daily/guess' && method === 'POST') {
        const body = await readBody<any>(request);
        const dateStr = isSafeDate(body?.date) ? body.date : todayUtc();
        if (dateStr > maxAllowedDate()) {
          return err('Future daily puzzles are locked until release day.', 403);
        }
        const game = body?.game;
        const sched = await getScheduleRow(env, dateStr);
        if (!sched) return err('Puzzle not found', 404);
        const secret = await getSigningSecret(env);

        if (game === 'frame') {
          const movie = await env.DB.prepare(`SELECT * FROM content_movies WHERE id = ?`).bind(sched.frame_movie_id).first<any>();
          if (!movie) return err('Movie missing', 404);
          const guessId = String(body?.movieId || '');
          const guessedMovie = guessId ? await env.DB.prepare(`SELECT id, title, year, media_type, phase FROM content_movies WHERE id = ?`).bind(guessId).first<any>() : null;
          const wrongCount = Math.max(0, Math.min(FRAME_MAX_GUESSES, Number(body?.wrongCount || 0)));
          const correct = guessId === movie.id;
          const nextWrong = correct ? wrongCount : wrongCount + 1;
          const finished = correct || nextWrong >= FRAME_MAX_GUESSES;
          const unlockHint = nextWrong >= 3 || finished;
          const unlockFrame2 = nextWrong >= FRAME_BONUS_AFTER || finished;
          const frame2Proxy = unlockFrame2 ? await issueImageUrl(env, secret, movie.frame2_url) : undefined;
          return json({
            correct,
            finished,
            feedback: buildMovieFeedback(guessedMovie, movie),
            frame1Hint: unlockHint ? movie.frame1_hint : undefined,
            frame2Url: frame2Proxy,
            frame2Hint: unlockFrame2 ? movie.frame2_hint : undefined,
            answer: finished ? { id: movie.id, title: movie.title, year: movie.year, mediaType: movie.media_type, phase: movie.phase } : undefined,
          });
        }

        if (game === 'blur' || game === 'zoom') {
          const charIdTarget = game === 'blur' ? sched.blur_char_id : sched.zoom_char_id;
          const char = await env.DB.prepare(`SELECT * FROM content_characters WHERE id = ?`).bind(charIdTarget).first<any>();
          if (!char) return err('Character missing', 404);
          const guessId = String(body?.charId || '');
          const guessedChar = guessId ? await env.DB.prepare(`SELECT id, name, team FROM content_characters WHERE id = ?`).bind(guessId).first<any>() : null;
          const unlimitedBlur = game === 'blur';
          const rawWrong = Number(body?.wrongCount || 0);
          const wrongCount = unlimitedBlur
            ? Math.max(0, Math.min(1000, Number.isFinite(rawWrong) ? Math.floor(rawWrong) : 0))
            : Math.max(0, Math.min(HERO_MAX_GUESSES, Number.isFinite(rawWrong) ? rawWrong : 0));
          const guessIdSafe = guessId;
          const correct = Boolean(guessIdSafe) && guessIdSafe === char.id;
          const nextWrong = correct ? wrongCount : wrongCount + 1;
          // Blurry Hero has unlimited guesses. It only ends on a correct guess, or when the player
          // explicitly gives up after at least 6 wrong guesses.
          const gaveUp = unlimitedBlur && body?.giveUp === true && !correct && wrongCount >= 6;
          const finished = correct || gaveUp || (!unlimitedBlur && nextWrong >= HERO_MAX_GUESSES);
          return json({
            correct,
            finished,
            lost: finished && !correct,
            gaveUp,
            feedback: buildCharFeedback(guessedChar, char),
            clue: nextWrong === 3 ? char.team : nextWrong >= 4 ? char.hint : undefined,
            answer: finished ? { id: char.id, name: char.name, actor: char.actor, team: char.team, hint: char.hint } : undefined,
          });
        }

        if (game === 'trivia') {
          const q = await env.DB.prepare(`SELECT * FROM content_trivia WHERE id = ?`).bind(String(body?.questionId || '')).first<any>();
          if (!q) return err('Question not found', 404);
          const optionIndex = Number(body?.optionIndex);
          return json({
            correct: optionIndex === q.correct_index,
            correctIndex: q.correct_index,
            explanation: q.explanation,
          });
        }

        if (game === 'quote') {
          const q = await env.DB.prepare(`SELECT * FROM content_quotes WHERE id = ?`).bind(String(body?.quoteId || '')).first<any>();
          if (!q) return err('Quote not found', 404);
          const optionIndex = Number(body?.optionIndex);
          return json({
            correct: optionIndex === q.correct_index,
            correctIndex: q.correct_index,
            missingPhrase: q.missing_phrase,
            characterName: q.character_name,
            sourceTitle: q.source_title,
            year: q.year,
          });
        }

        if (game === 'connections') {
          const conn = await env.DB.prepare(`SELECT * FROM content_connections WHERE id = ?`).bind(sched.connection_id).first<any>();
          if (!conn) return err('Connections puzzle missing', 404);
          const groups: ConnGroup[] = JSON.parse(conn.groups_json);
          const picked: string[] = Array.isArray(body?.items) ? body.items.map(String) : [];
          if (picked.length !== 4) return err('Select exactly 4 tiles');
          const pickedSet = new Set(picked);
          const solvedTiers = new Set<string>(Array.isArray(body?.solvedTiers) ? body.solvedTiers.map(String) : []);
          const mistakes = Math.max(0, Math.min(CONN_MAX_MISTAKES, Number(body?.mistakes || 0)));

          let matchedGroup: ConnGroup | null = null;
          let oneAway = false;
          for (const g of groups) {
            if (solvedTiers.has(g.tier)) continue;
            const overlap = g.items.filter((it) => pickedSet.has(it)).length;
            if (overlap === 4) { matchedGroup = g; break; }
            if (overlap === 3) oneAway = true;
          }
          if (matchedGroup) {
            const willFinish = solvedTiers.size + 1 === 4;
            return json({ match: true, group: matchedGroup, oneAway: false, finished: willFinish, won: willFinish });
          }
          const nextMistakes = mistakes + 1;
          const lost = nextMistakes >= CONN_MAX_MISTAKES;
          return json({
            match: false,
            oneAway,
            finished: lost,
            won: false,
            revealGroups: lost ? groups : undefined,
          });
        }

        if (game === 'timeline') {
          const tl = await env.DB.prepare(`SELECT * FROM content_timelines WHERE id = ?`).bind(sched.timeline_id).first<any>();
          if (!tl) return err('Timeline puzzle missing', 404);
          const events: TimelineEvent[] = JSON.parse(tl.events_json);
          const evIds = await makeTimelineEventIds(secret, `daily:${dateStr}:${tl.id}`, events.length);
          const idToIdx = new Map(evIds.map((id, i) => [id, i]));
          const submitted: string[] = Array.isArray(body?.order) ? body.order.map(String) : [];
          if (submitted.length !== events.length) return err('Order must include all 5 events');
          const mapped = submitted.map((eid) => idToIdx.get(eid));
          if (mapped.some((m) => m === undefined) || new Set(mapped).size !== events.length) {
            return err('Invalid event order payload');
          }
          const attempt = Math.max(1, Math.min(TIMELINE_MAX_ATTEMPTS, Number(body?.attempt || 1)));
          const positions = mapped.map((evIdx, pos) => evIdx === pos);
          const exactCount = positions.filter(Boolean).length;
          const won = exactCount === events.length;
          const finished = won || attempt >= TIMELINE_MAX_ATTEMPTS;
          return json({
            correct: won,
            positions,
            exactCount,
            finished,
            won,
            orderedEvents: finished ? events : undefined,
          });
        }

        return err('Unknown game type');
      }

      // === SAVE DAILY RESULT & UPDATE SERVER STREAK ===
      if (path === '/api/daily/complete' && method === 'POST') {
        const user = await getCurrentUser(request, env);
        if (!user) return json({ ok: false, guest: true });
        const body = await readBody<{
          date?: string; game?: string; status?: 'in_progress' | 'won' | 'lost';
          state?: unknown; guesses?: unknown[]; score?: number; maxScore?: number;
        }>(request);
        const dateStr = isSafeDate(body?.date) ? body.date : todayUtc();
        if (dateStr > maxAllowedDate()) {
          return err('Future daily puzzles are locked until release day.', 403);
        }
        const game = String(body?.game || '');
        if (!['frame', 'blur', 'zoom', 'trivia', 'quote', 'connections', 'timeline'].includes(game)) {
          return err('Invalid game key');
        }
        const status = body?.status === 'won' ? 'won' : body?.status === 'lost' ? 'lost' : 'in_progress';
        const now = new Date().toISOString();
        const savedPayload = body?.state !== undefined ? body.state : (body?.guesses || []);
        await env.DB.prepare(
          `INSERT INTO daily_progress (user_id, puzzle_date, game_key, status, guesses_json, score, max_score, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(user_id, puzzle_date, game_key) DO UPDATE SET status=excluded.status, guesses_json=excluded.guesses_json, score=excluded.score, max_score=excluded.max_score, updated_at=excluded.updated_at`
        ).bind(user.id, dateStr, game, status, JSON.stringify(savedPayload), Number(body?.score || 0), Number(body?.maxScore || 0), now).run();

        if (status === 'won' || status === 'lost') {
          await bumpUserStreak(env, user.id, game, dateStr, status === 'won');
          // Only increment overall daily streak on a WIN (never on losses!)
          if (status === 'won') {
            await bumpUserStreak(env, user.id, 'overall', dateStr, true);
          }
        }
        return json({ ok: true, streaks: await getUserStreaks(env, user.id, dateStr) });
      }

      // === UNLIMITED MODE (opaque encrypted round tokens + proxied images) ===
      if (path === '/api/unlimited/new' && method === 'GET') {
        const game = url.searchParams.get('game') || 'frame';
        const rawExclude = url.searchParams.get('exclude') || '';
        const secret = await getSigningSecret(env);
        let excludeId = '';
        if (rawExclude) {
          const decoded = await openRoundToken<{ g?: string; id?: string }>(secret, rawExclude);
          if (decoded && decoded.g === game && typeof decoded.id === 'string') {
            excludeId = decoded.id;
          }
        }

        if (game === 'frame') {
          const row = await env.DB.prepare(
            `SELECT * FROM content_movies WHERE active = 1 AND id != ? ORDER BY RANDOM() LIMIT 1`
          ).bind(excludeId).first<any>();
          if (!row) return err('No movies available', 404);
          const [roundToken, frame1Proxy] = await Promise.all([
            sealRoundToken(secret, { g: 'frame', id: row.id, n: randomId() }),
            issueImageUrl(env, secret, row.frame1_url),
          ]);
          return json({
            puzzleId: roundToken,
            frame1Url: frame1Proxy,
            maxGuesses: FRAME_MAX_GUESSES,
            bonusAfterWrong: FRAME_BONUS_AFTER,
          });
        }
        if (game === 'blur' || game === 'zoom') {
          const row = await env.DB.prepare(
            `SELECT * FROM content_characters WHERE active = 1 AND id != ? ORDER BY RANDOM() LIMIT 1`
          ).bind(excludeId).first<any>();
          if (!row) return err('No characters available', 404);
          const [roundToken, imgProxy] = await Promise.all([
            sealRoundToken(secret, { g: game, id: row.id, n: randomId() }),
            issueImageUrl(env, secret, row.image_url),
          ]);
          return json({
            puzzleId: roundToken,
            imageUrl: imgProxy,
            focalX: row.focal_x,
            focalY: row.focal_y,
            maxGuesses: HERO_MAX_GUESSES,
          });
        }
        if (game === 'trivia') {
          const [e, m, h, d] = await Promise.all([
            env.DB.prepare(`SELECT * FROM content_trivia WHERE active = 1 AND tier='easy' ORDER BY RANDOM() LIMIT 3`).all<any>(),
            env.DB.prepare(`SELECT * FROM content_trivia WHERE active = 1 AND tier='medium' ORDER BY RANDOM() LIMIT 3`).all<any>(),
            env.DB.prepare(`SELECT * FROM content_trivia WHERE active = 1 AND tier='hard' ORDER BY RANDOM() LIMIT 3`).all<any>(),
            env.DB.prepare(`SELECT * FROM content_trivia WHERE active = 1 AND tier='deep' ORDER BY RANDOM() LIMIT 1`).all<any>(),
          ]);
          const all = [...(e.results || []), ...(m.results || []), ...(h.results || []), ...(d.results || [])];
          return json({
            puzzleId: await sealRoundToken(secret, { g: 'trivia', id: randomId('t'), n: randomId() }),
            questions: all.map((t: any) => ({ id: t.id, tier: t.tier, question: t.question, options: JSON.parse(t.options_json), franchise: t.franchise })),
          });
        }
        if (game === 'quote') {
          const rows = await env.DB.prepare(`SELECT * FROM content_quotes WHERE active = 1 ORDER BY RANDOM() LIMIT 5`).all<any>();
          return json({
            puzzleId: await sealRoundToken(secret, { g: 'quote', id: randomId('q'), n: randomId() }),
            quotes: (rows.results || []).map((q: any) => ({ id: q.id, prefix: q.prefix, suffix: q.suffix, options: JSON.parse(q.options_json) })),
          });
        }
        if (game === 'connections') {
          const row = await env.DB.prepare(`SELECT * FROM content_connections WHERE active = 1 AND id != ? ORDER BY RANDOM() LIMIT 1`).bind(excludeId).first<any>();
          if (!row) return err('No connections available', 404);
          const groups: ConnGroup[] = JSON.parse(row.groups_json);
          const roundToken = await sealRoundToken(secret, { g: 'connections', id: row.id, n: randomId() });
          return json({ puzzleId: roundToken, title: row.title, tiles: seededShuffle(groups.flatMap((g) => g.items), randomId()), maxMistakes: CONN_MAX_MISTAKES });
        }
        if (game === 'timeline') {
          const row = await env.DB.prepare(`SELECT * FROM content_timelines WHERE active = 1 AND id != ? ORDER BY RANDOM() LIMIT 1`).bind(excludeId).first<any>();
          if (!row) return err('No timelines available', 404);
          const events: TimelineEvent[] = JSON.parse(row.events_json);
          const nonce = randomId('n');
          const [roundToken, evIds] = await Promise.all([
            sealRoundToken(secret, { g: 'timeline', id: row.id, n: nonce }),
            makeTimelineEventIds(secret, `unl:${nonce}:${row.id}`, events.length),
          ]);
          return json({
            puzzleId: roundToken,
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
        const game = body?.game;
        const secret = await getSigningSecret(env);

        if (game === 'trivia') {
          const q = await env.DB.prepare(`SELECT * FROM content_trivia WHERE id = ?`).bind(String(body?.questionId || '')).first<any>();
          if (!q) return err('Question missing', 404);
          return json({ correct: Number(body?.optionIndex) === q.correct_index, correctIndex: q.correct_index, explanation: q.explanation });
        }
        if (game === 'quote') {
          const q = await env.DB.prepare(`SELECT * FROM content_quotes WHERE id = ?`).bind(String(body?.quoteId || '')).first<any>();
          if (!q) return err('Quote missing', 404);
          return json({ correct: Number(body?.optionIndex) === q.correct_index, correctIndex: q.correct_index, missingPhrase: q.missing_phrase, characterName: q.character_name, sourceTitle: q.source_title, year: q.year });
        }

        const token = String(body?.puzzleId || '');
        const decoded = await openRoundToken<{ g?: string; id?: string; n?: string }>(secret, token);
        if (!decoded || decoded.g !== game || !decoded.id) {
          return err('Invalid or expired round token', 400);
        }
        const realId = decoded.id;

        if (game === 'frame') {
          const movie = await env.DB.prepare(`SELECT * FROM content_movies WHERE id = ?`).bind(realId).first<any>();
          if (!movie) return err('Movie missing', 404);
          const guessId = String(body?.movieId || '');
          const guessedMovie = guessId ? await env.DB.prepare(`SELECT id, title, year, media_type, phase FROM content_movies WHERE id = ?`).bind(guessId).first<any>() : null;
          const wrongCount = Math.max(0, Math.min(FRAME_MAX_GUESSES, Number(body?.wrongCount || 0)));
          const correct = guessId === movie.id;
          const nextWrong = correct ? wrongCount : wrongCount + 1;
          const finished = correct || nextWrong >= FRAME_MAX_GUESSES;
          const unlockHint = nextWrong >= 3 || finished;
          const unlock = nextWrong >= FRAME_BONUS_AFTER || finished;
          const frame2Proxy = unlock ? await issueImageUrl(env, secret, movie.frame2_url) : undefined;
          return json({
            correct,
            finished,
            feedback: buildMovieFeedback(guessedMovie, movie),
            frame1Hint: unlockHint ? movie.frame1_hint : undefined,
            frame2Url: frame2Proxy,
            frame2Hint: unlock ? movie.frame2_hint : undefined,
            answer: finished ? { id: movie.id, title: movie.title, year: movie.year, mediaType: movie.media_type, phase: movie.phase } : undefined,
          });
        }
        if (game === 'blur' || game === 'zoom') {
          const char = await env.DB.prepare(`SELECT * FROM content_characters WHERE id = ?`).bind(realId).first<any>();
          if (!char) return err('Character missing', 404);
          const guessId = String(body?.charId || '');
          const guessedChar = guessId ? await env.DB.prepare(`SELECT id, name, team FROM content_characters WHERE id = ?`).bind(guessId).first<any>() : null;
          const unlimitedBlur = game === 'blur';
          const rawWrong = Number(body?.wrongCount || 0);
          const wrongCount = unlimitedBlur
            ? Math.max(0, Math.min(1000, Number.isFinite(rawWrong) ? Math.floor(rawWrong) : 0))
            : Math.max(0, Math.min(HERO_MAX_GUESSES, Number.isFinite(rawWrong) ? rawWrong : 0));
          const guessIdSafe = guessId;
          const correct = Boolean(guessIdSafe) && guessIdSafe === char.id;
          const nextWrong = correct ? wrongCount : wrongCount + 1;
          // Blurry Hero has unlimited guesses. It only ends on a correct guess, or when the player
          // explicitly gives up after at least 6 wrong guesses.
          const gaveUp = unlimitedBlur && body?.giveUp === true && !correct && wrongCount >= 6;
          const finished = correct || gaveUp || (!unlimitedBlur && nextWrong >= HERO_MAX_GUESSES);
          return json({
            correct,
            finished,
            lost: finished && !correct,
            gaveUp,
            feedback: buildCharFeedback(guessedChar, char),
            clue: nextWrong === 3 ? char.team : nextWrong >= 4 ? char.hint : undefined,
            answer: finished ? { id: char.id, name: char.name, actor: char.actor, team: char.team, hint: char.hint } : undefined,
          });
        }
        if (game === 'connections') {
          const conn = await env.DB.prepare(`SELECT * FROM content_connections WHERE id = ?`).bind(realId).first<any>();
          if (!conn) return err('Puzzle missing', 404);
          const groups: ConnGroup[] = JSON.parse(conn.groups_json);
          const picked: string[] = Array.isArray(body?.items) ? body.items.map(String) : [];
          if (picked.length !== 4) return err('Select exactly 4 tiles');
          const pickedSet = new Set(picked);
          const solvedTiers = new Set<string>(Array.isArray(body?.solvedTiers) ? body.solvedTiers.map(String) : []);
          const mistakes = Math.max(0, Math.min(CONN_MAX_MISTAKES, Number(body?.mistakes || 0)));
          let matchedGroup: ConnGroup | null = null;
          let oneAway = false;
          for (const g of groups) {
            if (solvedTiers.has(g.tier)) continue;
            const overlap = g.items.filter((it) => pickedSet.has(it)).length;
            if (overlap === 4) { matchedGroup = g; break; }
            if (overlap === 3) oneAway = true;
          }
          if (matchedGroup) {
            const won = solvedTiers.size + 1 === 4;
            return json({ match: true, group: matchedGroup, oneAway: false, finished: won, won });
          }
          const lost = mistakes + 1 >= CONN_MAX_MISTAKES;
          return json({ match: false, oneAway, finished: lost, won: false, revealGroups: lost ? groups : undefined });
        }
        if (game === 'timeline') {
          const tl = await env.DB.prepare(`SELECT * FROM content_timelines WHERE id = ?`).bind(realId).first<any>();
          if (!tl) return err('Puzzle missing', 404);
          const events: TimelineEvent[] = JSON.parse(tl.events_json);
          const evIds = await makeTimelineEventIds(secret, `unl:${decoded.n || ''}:${tl.id}`, events.length);
          const idToIdx = new Map(evIds.map((id, i) => [id, i]));
          const submitted: string[] = Array.isArray(body?.order) ? body.order.map(String) : [];
          if (submitted.length !== events.length) return err('Order must include all 5 events');
          const mapped = submitted.map((eid) => idToIdx.get(eid));
          if (mapped.some((m) => m === undefined) || new Set(mapped).size !== events.length) {
            return err('Invalid event order payload');
          }
          const attempt = Math.max(1, Math.min(TIMELINE_MAX_ATTEMPTS, Number(body?.attempt || 1)));
          const positions = mapped.map((evIdx, pos) => evIdx === pos);
          const exactCount = positions.filter(Boolean).length;
          const won = exactCount === events.length;
          const finished = won || attempt >= TIMELINE_MAX_ATTEMPTS;
          return json({ correct: won, positions, exactCount, finished, won, orderedEvents: finished ? events : undefined });
        }
        return err('Unknown game');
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
            body?.zoomCharId || existing.zoom_char_id,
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
            `INSERT OR REPLACE INTO content_movies (id, title, year, media_type, phase, frame1_url, frame1_hint, frame2_url, frame2_hint, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
          ).bind(id, String(b.title).trim(), Number(b.year) || 2025, b.mediaType === 'show' ? 'show' : 'movie', String(b.phase || 'MCU'), b.frame1Url.trim(), String(b.frame1Hint || ''), b.frame2Url.trim(), String(b.frame2Hint || '')).run();
          return json({ ok: true, id }, 201);
        }
        const movMatch = path.match(/^\/api\/admin\/movies\/([^/]+)$/);
        if (movMatch && method === 'PUT') {
          const b = await readBody<any>(request);
          if (!b?.title || !isSafeUrl(b?.frame1Url) || !isSafeUrl(b?.frame2Url)) return err('Valid title and image URLs required');
          await env.DB.prepare(
            `UPDATE content_movies SET title=?, year=?, media_type=?, phase=?, frame1_url=?, frame1_hint=?, frame2_url=?, frame2_hint=?, active=? WHERE id=?`
          ).bind(String(b.title).trim(), Number(b.year) || 2025, b.mediaType === 'show' ? 'show' : 'movie', String(b.phase || 'MCU'), b.frame1Url.trim(), String(b.frame1Hint || ''), b.frame2Url.trim(), String(b.frame2Hint || ''), b.active === false ? 0 : 1, movMatch[1]).run();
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
          if (!b?.name || !isSafeUrl(b?.imageUrl)) return err('Name and valid image URL required');
          const id = b.id?.trim() || randomId('chr');
          await env.DB.prepare(
            `INSERT OR REPLACE INTO content_characters (id, name, actor, team, image_url, focal_x, focal_y, hint, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`
          ).bind(id, String(b.name).trim(), String(b.actor || ''), String(b.team || 'MCU'), b.imageUrl.trim(), Number(b.focalX ?? 50), Number(b.focalY ?? 28), String(b.hint || '')).run();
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
          const tier = ['easy', 'medium', 'hard', 'deep'].includes(b.tier) ? b.tier : 'medium';
          const id = b.id?.trim() || randomId('trv');
          await env.DB.prepare(
            `INSERT OR REPLACE INTO content_trivia (id, tier, question, options_json, correct_index, explanation, franchise, active) VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
          ).bind(id, tier, String(b.question).trim(), JSON.stringify(b.options.map(String)), Number(b.correctIndex) || 0, String(b.explanation || ''), String(b.franchise || 'MCU')).run();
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
          const id = b.id?.trim() || randomId('qte');
          await env.DB.prepare(
            `INSERT OR REPLACE INTO content_quotes (id, prefix, missing_phrase, suffix, options_json, correct_index, character_name, source_title, year, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
          ).bind(id, String(b.prefix).trim(), String(b.missingPhrase).trim(), String(b.suffix || ''), JSON.stringify(b.options.map(String)), Number(b.correctIndex) || 0, String(b.characterName || ''), String(b.sourceTitle || ''), Number(b.year) || 2019).run();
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
