import type { GameKey, StreakEntry, DailyResultsSummary } from './types';

const STREAKS_KEY = 'assemble_daily_streaks_v1';
const DAILY_STATE_KEY = 'assemble_daily_state_v1';
const SUMMARY_KEY = 'assemble_daily_summary_v1';
const DIST_KEY = 'assemble_daily_dist_v1';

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

export function loadGuessDist(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(DIST_KEY) || '{}'); } catch { return {}; }
}

export function recordGuessDist(game: GameKey, won: boolean, bucket: number) {
  if (game !== 'frame' && game !== 'blur' && game !== 'zoom') return;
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

function blurDots(guesses: number, won: boolean): string {
  const n = Math.max(1, Math.min(guesses, 12));
  const squares: string[] = [];
  for (let i = 1; i <= n; i++) {
    squares.push(won && (i === guesses || (guesses > 12 && i === n)) ? '🟩' : '🟥');
  }
  if (guesses > 12) squares.push('…');
  return squares.join('');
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
  const head = `Assemble Daily #${dayNumber} (${dateStr})`;
  if (game === 'frame') {
    const won = res.status === 'won';
    return `${head} — 🎬 Frame: ${won ? `${res.guesses}/${res.max}` : `X/${res.max}`}\n${rowDots(res.guesses, res.max, won)}`;
  }
  if (game === 'blur') {
    const won = res.status === 'won';
    return `${head} — 😶‍🌫️ Blurry: ${won ? `${res.guesses}/${res.max}` : `X/${res.max}`}\n${rowDots(res.guesses, res.max, won)}`;
  }
  if (game === 'zoom') {
    const won = res.status === 'won';
    return `${head} — 🔍 Zoom: ${won ? `${res.guesses}/${res.max}` : `X/${res.max}`}\n${rowDots(res.guesses, res.max, won)}`;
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
    const grid = '🟦'.repeat(res.solved) + '⬛'.repeat(Math.max(0, 4 - res.solved));
    return `${head} — 🧩 4×4: ${res.status === 'won' ? `✓ (${res.mistakes} mistakes)` : `${res.solved}/4`}\n${grid}`;
  }
  const grid = '🟩'.repeat(res.locked) + '🟥'.repeat(Math.max(0, 5 - res.locked));
  return `${head} — ⏳ Timeline: ${res.status === 'won' ? `${res.attempts}/4` : `${res.locked}/5 locked`}\n${grid}`;
}

export function buildBragMessage(dayNumber: number, dateStr: string, summary: DailyResultsSummary, overallStreak: number): string {
  const framePart = summary.frame
    ? `🎬 Frame: ${summary.frame.status === 'won' ? `${summary.frame.guesses}/${summary.frame.max}` : `X/${summary.frame.max}`}`
    : '🎬 Frame: —';
  const blurPart = summary.blur
    ? `😶‍🌫️ Blurry: ${summary.blur.status === 'won' ? `${summary.blur.guesses} ${summary.blur.guesses === 1 ? 'try' : 'tries'}` : 'gave up'}`
    : '😶‍🌫️ Blurry: —';
  const zoomPart = summary.zoom
    ? `🔍 Zoom: ${summary.zoom.status === 'won' ? `${summary.zoom.guesses}/${summary.zoom.max}` : `X/${summary.zoom.max}`}`
    : '🔍 Zoom: —';
  const trvPart = summary.trivia ? `🧠 Trivia: ${summary.trivia.score}/${summary.trivia.max}` : '🧠 Trivia: —';
  const qtePart = summary.quote ? `💬 Quote: ${summary.quote.score}/${summary.quote.max}` : '💬 Quote: —';
  const conPart = summary.connections
    ? `🧩 4×4: ${summary.connections.status === 'won' ? `✓(${summary.connections.mistakes}m)` : `${summary.connections.solved}/4`}`
    : '🧩 4×4: —';
  const tmlPart = summary.timeline
    ? `⏳ Timeline: ${summary.timeline.status === 'won' ? `${summary.timeline.attempts}/4` : `${summary.timeline.locked}/5`}`
    : '⏳ Timeline: —';

  return `ASSEMBLE DAILY #${dayNumber} (${dateStr}) • 🔥${overallStreak}\n${framePart} | ${blurPart} | ${zoomPart}\n${trvPart} | ${qtePart} | ${conPart} | ${tmlPart}`;
}
