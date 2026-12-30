import type { GameKey, StreakEntry, DailyResultsSummary } from './types';
import { GAME_KEYS } from './types';

const STREAKS_KEY = 'assemble_daily_streaks_v1';
const DAILY_STATE_KEY = 'assemble_daily_state_v1';
const SUMMARY_KEY = 'assemble_daily_summary_v1';
const DIST_KEY = 'assemble_daily_dist_v1';

/** Day #1 of the Daily Gauntlet. Single source of truth so the banner, share text and completion card can never disagree after a reload. */
export const SCHEDULE_START = '2026-12-24';

export function dayNumberForDate(dateStr: string): number {
  const start = new Date(SCHEDULE_START + 'T00:00:00Z').getTime();
  const cur = new Date(dateStr + 'T00:00:00Z').getTime();
  if (!Number.isFinite(cur)) return 1;
  return Math.max(1, Math.floor((cur - start) / 86400_000) + 1);
}

export function getLocalToday(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function prevDate(dateStr: string): string {
  const d = new Date(dateStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export function normalizeStreak(s: StreakEntry | undefined, refDate: string): StreakEntry {
  if (!s) return { current: 0, best: 0, lastDate: null, played: 0, won: 0 };
  const yesterday = prevDate(refDate);
  const current = s.lastDate && s.lastDate >= yesterday ? s.current : 0;
  return { ...s, current };
}

export function loadStreaks(refDate?: string): Record<string, StreakEntry> {
  try {
    const raw = JSON.parse(localStorage.getItem(STREAKS_KEY) || '{}') as Record<string, StreakEntry>;
    const ref = refDate || getLocalToday();
    const out: Record<string, StreakEntry> = {};
    for (const [k, v] of Object.entries(raw)) {
      out[k] = normalizeStreak(v, ref);
    }
    return out;
  } catch { return {}; }
}

export function saveStreaks(map: Record<string, StreakEntry>) {
  try { localStorage.setItem(STREAKS_KEY, JSON.stringify(map)); } catch {}
}

export function recordLocalStreak(key: GameKey | 'overall', dateStr: string, won: boolean): Record<string, StreakEntry> {
  const map = loadStreaks(dateStr);
  const cur = map[key] || { current: 0, best: 0, lastDate: null, played: 0, won: 0 };
  if (cur.lastDate === dateStr) return map;
  const consec = cur.lastDate === prevDate(dateStr);
  const current = won ? (consec ? cur.current + 1 : 1) : 0;
  map[key] = {
    current,
    best: Math.max(cur.best, current),
    lastDate: dateStr,
    played: cur.played + 1,
    won: cur.won + (won ? 1 : 0),
  };
  saveStreaks(map);
  return map;
}

/**
 * Overall Daily definition (shown in Help/Stats):
 * a Gauntlet day is "played" once all 7 games are finished, and "won"
 * when at least 4 of the 7 games were won. The overall streak counts
 * consecutive Gauntlet-win days. This replaces the old "≥1 win = day won,
 * played only counted on wins" rule that always showed Win % 100.
 */
export const GAUNTLET_WIN_THRESHOLD = 4;

export function gauntletWins(summary: DailyResultsSummary): number {
  return GAME_KEYS.filter((k) => summary[k]?.status === 'won').length;
}

export function gauntletComplete(summary: DailyResultsSummary): boolean {
  return GAME_KEYS.every((k) => Boolean(summary[k]));
}

export function recordOverallGauntlet(dateStr: string, summary: DailyResultsSummary): Record<string, StreakEntry> | null {
  if (!gauntletComplete(summary)) return null;
  return recordLocalStreak('overall', dateStr, gauntletWins(summary) >= GAUNTLET_WIN_THRESHOLD);
}

export function loadGuessDist(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(DIST_KEY) || '{}'); } catch { return {}; }
}

export function recordGuessDist(game: GameKey, won: boolean, bucket: number) {
  if (game !== 'frame' && game !== 'blur') return;
  try {
    const dist = loadGuessDist();
    const k = won ? `${game}:${bucket}` : `${game}:X`;
    dist[k] = (dist[k] || 0) + 1;
    localStorage.setItem(DIST_KEY, JSON.stringify(dist));
  } catch {}
}

export function loadDailyState<T>(dateStr: string, game: GameKey): T | null {
  try {
    const all = JSON.parse(localStorage.getItem(DAILY_STATE_KEY) || '{}');
    return all[`${dateStr}:${game}`] || null;
  } catch { return null; }
}

export function saveDailyState<T>(dateStr: string, game: GameKey, value: T) {
  try {
    const all = JSON.parse(localStorage.getItem(DAILY_STATE_KEY) || '{}');
    all[`${dateStr}:${game}`] = value;
    localStorage.setItem(DAILY_STATE_KEY, JSON.stringify(all));
  } catch {}
}

export function loadDailySummary(dateStr: string): DailyResultsSummary {
  try {
    const all = JSON.parse(localStorage.getItem(SUMMARY_KEY) || '{}');
    return all[dateStr] || {};
  } catch { return {}; }
}

export function saveDailySummary(dateStr: string, partial: Partial<DailyResultsSummary>): DailyResultsSummary {
  try {
    const all = JSON.parse(localStorage.getItem(SUMMARY_KEY) || '{}');
    const next = { ...(all[dateStr] || {}), ...partial };
    all[dateStr] = next;
    localStorage.setItem(SUMMARY_KEY, JSON.stringify(all));
    return next;
  } catch { return partial as DailyResultsSummary; }
}

/** Confirm before discarding an unfinished Unlimited/Bonus round. Returns true if it is safe to start a new round. */
export function confirmDiscardRound(inProgress: boolean, label = 'round'): boolean {
  if (!inProgress) return true;
  try {
    return window.confirm(`Start a new ${label}? Your unfinished ${label} will be discarded.`);
  } catch {
    return true;
  }
}

function rowDots(guesses: number, max: number, won: boolean): string {
  const squares: string[] = [];
  for (let i = 1; i <= max; i++) {
    if (won && i === guesses) squares.push('🟩');
    else if (i < guesses || (!won && i <= max)) squares.push('🟥');
    else squares.push('⬛');
  }
  return squares.join('');
}

export function buildGameShareText(game: GameKey, dayNumber: number, dateStr: string, res: any): string {
  const head = `Arcade 616 — Daily Gauntlet #${dayNumber} (${dateStr})`;
  if (game === 'frame') {
    const won = res.status === 'won';
    return `${head} — 🎬 Frame: ${won ? `${res.guesses}/${res.max} guesses` : `X/${res.max} guesses`}\n${rowDots(res.guesses, res.max, won)}`;
  }
  if (game === 'blur') {
    // Unlimited guesses; 6 is par. Dots cap at par, count is exact.
    const won = res.status === 'won';
    const par = res.max || 6;
    return `${head} — 😶‍🌫️ Blurry: ${won ? `${res.guesses} guess${res.guesses === 1 ? '' : 'es'} (par ${par})` : `gave up after ${res.guesses} guesses (par ${par})`}\n${rowDots(Math.min(res.guesses, par), par, won)}`;
  }
  if (game === 'boxoffice') {
    const grid = Array.from({ length: res.max }, (_, i) => (i < res.score ? '🟩' : '🟥')).join('');
    return `${head} — 💰 Box Office Duel: ${res.score}/${res.max} duels\n${grid}`;
  }
  if (game === 'trivia') {
    const grid = Array.from({ length: res.max }, (_, i) => (i < res.score ? '🟩' : '🟥')).join('');
    return `${head} — 🧠 Trivia: ${res.score}/${res.max}\n${grid}`;
  }
  if (game === 'quote') {
    const grid = Array.from({ length: res.max }, (_, i) => (i < res.score ? '🟩' : '🟥')).join('');
    return `${head} — 💬 Quotes: ${res.score}/${res.max}\n${grid}`;
  }
  if (game === 'connections') {
    // Only groups the player actually solved count — never the revealed board.
    const solved = Math.max(0, Math.min(4, Number(res.solved) || 0));
    const grid = '🟦'.repeat(solved) + '⬛'.repeat(4 - solved);
    return `${head} — 🧩 4×4: ${solved}/4 groups${res.status === 'won' ? ` ✓ (${res.mistakes} mistakes)` : ''}\n${grid}`;
  }
  const grid = '🟩'.repeat(res.locked) + '🟥'.repeat(Math.max(0, 5 - res.locked));
  return `${head} — ⏳ Timeline: ${res.status === 'won' ? `${res.attempts}/4 attempts` : `${res.locked}/5 locked`}\n${grid}`;
}

export function buildBragMessage(dayNumber: number, dateStr: string, summary: DailyResultsSummary, overallStreak: number): string {
  const framePart = summary.frame
    ? `🎬 Frame: ${summary.frame.status === 'won' ? `${summary.frame.guesses}/${summary.frame.max}` : `X/${summary.frame.max}`}`
    : '🎬 Frame: —';
  const blurPart = summary.blur
    ? `😶‍🌫️ Blurry: ${summary.blur.status === 'won' ? `${summary.blur.guesses} tries` : 'gave up'}`
    : '😶‍🌫️ Blurry: —';
  const boxPart = summary.boxoffice
    ? `💰 Box Office: ${summary.boxoffice.score}/${summary.boxoffice.max}`
    : '💰 Box Office: —';
  const trvPart = summary.trivia ? `🧠 Trivia: ${summary.trivia.score}/${summary.trivia.max}` : '🧠 Trivia: —';
  const qtePart = summary.quote ? `💬 Quote: ${summary.quote.score}/${summary.quote.max}` : '💬 Quote: —';
  const conPart = summary.connections
    ? `🧩 4×4: ${summary.connections.solved}/4 groups${summary.connections.status === 'won' ? ` ✓(${summary.connections.mistakes}m)` : ''}`
    : '🧩 4×4: —';
  const tmlPart = summary.timeline
    ? `⏳ Timeline: ${summary.timeline.status === 'won' ? `${summary.timeline.attempts}/4 attempts` : `${summary.timeline.locked}/5 locked`}`
    : '⏳ Timeline: —';

  return `ARCADE 616 — DAILY GAUNTLET #${dayNumber} (${dateStr}) • 🔥${overallStreak}\n${framePart} | ${blurPart} | ${boxPart}\n${trvPart} | ${qtePart} | ${conPart} | ${tmlPart}`;
}

/** Preserve an in-progress Unlimited round across tab switches (session only). */
export function loadUnlimitedState<T>(game: string, roundKey: string): T | null {
  if (!roundKey) return null;
  try {
    const raw = sessionStorage.getItem(`assemble_unlimited_${game}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && parsed.roundKey === roundKey ? (parsed.state as T) : null;
  } catch { return null; }
}

export function saveUnlimitedState(game: string, roundKey: string, state: unknown) {
  if (!roundKey) return;
  try { sessionStorage.setItem(`assemble_unlimited_${game}`, JSON.stringify({ roundKey, state })); } catch {}
}

/** Keep the current Unlimited Frame deck/round in this tab through a refresh. */
export interface FrameRoundEntry {
  game: 'frame'; frameDate: string; stateToken: string; puzzleId: string;
  frame1Url: string; maxGuesses: number; bonusAfterWrong: number;
  framePoolSize: number; framePoolPosition: number; frameCount?: number;
}
const FRAME_ROUND_KEY = 'assemble_unlimited_frame_round_v1';
export function loadFrameRound(): FrameRoundEntry | null {
  try {
    const r = JSON.parse(sessionStorage.getItem(FRAME_ROUND_KEY) || 'null');
    if (r?.game !== 'frame' || typeof r.frameDate !== 'string' ||
      typeof r.stateToken !== 'string' || !r.stateToken || r.stateToken.length > 4096 ||
      typeof r.frame1Url !== 'string' || !/^\/api\/img\/[a-f0-9]{16,48}$/.test(r.frame1Url) ||
      !Number.isInteger(r.framePoolSize) || r.framePoolSize < 1 ||
      !Number.isInteger(r.framePoolPosition) || r.framePoolPosition < 1 || r.framePoolPosition > r.framePoolSize) return null;
    return r;
  } catch { return null; }
}
export function saveFrameRound(round: FrameRoundEntry) {
  try { sessionStorage.setItem(FRAME_ROUND_KEY, JSON.stringify(round)); } catch {}
}
