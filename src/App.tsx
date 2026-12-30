import React, { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import {
  BrandMarkIcon,
  CalendarIcon,
  InfinityNavIcon,
  StreakFlameIcon,
  HelpIcon,
  UserPlusIcon,
  LogOutIcon,
  GAME_META,
  GAME_META_MAP,
  SparklesIcon,
  type GameMeta,
} from './components/Icons';
import {
  GameStepper,
  PrevNextBar,
  GauntletCompleteBanner,
  type GameBadgeState,
} from './components/GameFlow';
import { api } from './lib/api';
import {
  getLocalToday, loadStreaks, saveStreaks, recordLocalStreak, recordGuessDist,
  loadDailySummary, saveDailySummary, loadDailyState, normalizeStreak, prevDate,
  dayNumberForDate, recordOverallGauntlet, loadFrameRound, saveFrameRound,
} from './lib/storage';
import type {
  GameKey, BonusKey, CatalogMovie, CatalogCharacter, DailyPayload, PublicUser, StreakEntry, DailyResultsSummary,
} from './lib/types';
import { GAME_KEYS } from './lib/types';
import { BragChatbox, type BragChatboxHandle } from './components/BragChatbox';
import { AuthModal } from './components/AuthModal';
import { StreaksModal } from './components/StreaksModal';
import { FrameGame } from './games/FrameGame';
import { HeroRevealGame } from './games/HeroRevealGame';
import { TriviaGame } from './games/TriviaGame';
import { QuoteGame } from './games/QuoteGame';
import { ConnectionsGame } from './games/ConnectionsGame';
import { TimelineGame } from './games/TimelineGame';
import { BoxOfficeGame } from './games/BoxOfficeGame';
import { BonusGame, BONUS_META } from './games/BonusGames';
import { AdminPage } from './pages/AdminPage';

import { LiveGauntlet } from './live/LiveGauntlet';
import { useGauntletPresence } from './live/useGauntletPresence';
import { MultiversePlanet } from './components/MultiversePlanet';

type Route = 'live' | 'daily' | 'unlimited' | 'bonus' | 'archive' | 'admin';

interface LocationState { route: Route; game: GameKey; bonus: BonusKey; date: string }

/** Deep links: /daily/frame, /unlimited/boxoffice, /bonus/whosaid, /archive/2026-12-25/trivia */
function parseLocation(): LocationState {
  const parts = window.location.pathname.split('/').filter(Boolean);
  const today = getLocalToday();
  const asGame = (v?: string): GameKey => (GAME_KEYS as string[]).includes(v || '') ? (v as GameKey) : 'frame';
  const asBonus = (v?: string): BonusKey => (['whosaid', 'emoji', 'casting'].includes(v || '') ? (v as BonusKey) : 'whosaid');
  if (parts[0] === 'gauntlet') return { route: 'live', game: 'frame', bonus: 'whosaid', date: today };
  if (parts[0] === 'admin') return { route: 'admin', game: 'frame', bonus: 'whosaid', date: today };
  if (parts[0] === 'unlimited') return { route: 'unlimited', game: asGame(parts[1]), bonus: 'whosaid', date: today };
  if (parts[0] === 'bonus') return { route: 'bonus', game: 'frame', bonus: asBonus(parts[1]), date: today };
  if (parts[0] === 'archive' && !parts[1]) return { route: 'archive', game: 'frame', bonus: 'whosaid', date: today };
  if (parts[0] === 'archive' && /^\d{4}-\d{2}-\d{2}$/.test(parts[1] || '') && parts[1] <= today) {
    return { route: 'daily', game: asGame(parts[2]), bonus: 'whosaid', date: parts[1] };
  }
  return { route: 'daily', game: asGame(parts[0] === 'daily' ? parts[1] : undefined), bonus: 'whosaid', date: today };
}

function pathFor(route: Route, game: GameKey, bonus: BonusKey, date: string): string {
  if (route === 'live') return '/gauntlet';
  if (route === 'admin') return '/admin';
  if (route === 'unlimited') return `/unlimited/${game}`;
  if (route === 'bonus') return `/bonus/${bonus}`;
  if (route === 'archive') return '/archive';
  return date === getLocalToday() ? `/daily/${game}` : `/archive/${date}/${game}`;
}

function archiveDates(): string[] {
  const out: string[] = [];
  const today = getLocalToday();
  const d = new Date('2026-12-24T00:00:00Z');
  while (d.toISOString().slice(0, 10) <= today) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out.reverse();
}

function formatCountdownToMidnight(): string {
  const now = new Date();
  const next = new Date(now);
  next.setHours(24, 0, 0, 0);
  const diff = Math.max(0, next.getTime() - now.getTime());
  const h = Math.floor(diff / 3600_000);
  const m = Math.floor((diff % 3600_000) / 60_000);
  const s = Math.floor((diff % 60_000) / 1000);
  return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
}

export default function App() {
  const [initialLoc] = useState<LocationState>(parseLocation);
  const [route, setRoute] = useState<Route>(initialLoc.route);
  const [activeGame, setActiveGame] = useState<GameKey>(initialLoc.game);
  const [activeBonus, setActiveBonus] = useState<BonusKey>(initialLoc.bonus);
  const [transitionDir, setTransitionDir] = useState<'next' | 'prev'>('next');
  const [dateStr, setDateStr] = useState(initialLoc.date);
  const [countdown, setCountdown] = useState(formatCountdownToMidnight);
  const [movies, setMovies] = useState<CatalogMovie[]>([]);
  const [characters, setCharacters] = useState<CatalogCharacter[]>([]);
  const [daily, setDaily] = useState<DailyPayload | null>(null);
  const [unlimitedData, setUnlimitedData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState('');
  const [user, setUser] = useState<PublicUser | null>(null);
  const [streaks, setStreaks] = useState<Record<string, StreakEntry>>(() => loadStreaks(getLocalToday()));
  const [summary, setSummary] = useState<DailyResultsSummary>(() => loadDailySummary(initialLoc.date));
  const [showAccountMenu, setShowAccountMenu] = useState(false);
  const [unlimitedTally, setUnlimitedTally] = useState<Record<string, { played: number; won: number }>>({});
  const unlimitedCache = useRef<Record<string, any>>({});
  const unlimitedLoadId = useRef(0);
  const unlimitedCounted = useRef<Set<string>>(new Set());
  const [showAuth, setShowAuth] = useState(false);
  const [showStreaks, setShowStreaks] = useState(false);
  const waiting = useGauntletPresence(route !== 'live' && route !== 'admin');
  const [reload, setReload] = useState(0);

  // True only while the player is viewing the day that was "today" when they
  // arrived; opening yesterday from the archive must not bounce to today.
  const viewingTodayRef = useRef(initialLoc.date === getLocalToday());
  const stageAnchorRef = useRef<HTMLDivElement>(null);
  const chatboxRef = useRef<BragChatboxHandle>(null);

  const navigate = useCallback((r: Route, game: GameKey = activeGame, bonus: BonusKey = activeBonus, date: string = dateStr) => {
    setRoute(r);
    setActiveGame(game);
    setActiveBonus(bonus);
    setDateStr(date);
    viewingTodayRef.current = date === getLocalToday();
    setSummary(loadDailySummary(date));
    const path = pathFor(r, game, bonus, date);
    if (window.location.pathname !== path) window.history.pushState({}, '', path);
  }, [activeGame, activeBonus, dateStr]);

  useEffect(() => {
    if (!showAccountMenu) return;
    const onDoc = (e: MouseEvent) => {
      if (!(e.target as HTMLElement)?.closest?.('.account-menu-wrap')) setShowAccountMenu(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setShowAccountMenu(false); };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [showAccountMenu]);

  useEffect(() => {
    const onPop = () => {
      const loc = parseLocation();
      setRoute(loc.route);
      setActiveGame(loc.game);
      setActiveBonus(loc.bonus);
      setDateStr(loc.date);
      viewingTodayRef.current = loc.date === getLocalToday();
      setSummary(loadDailySummary(loc.date));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Live countdown timer + automatic midnight date rollover
  useEffect(() => {
    const id = setInterval(() => {
      setCountdown(formatCountdownToMidnight());
      const nowDate = getLocalToday();
      setDateStr((prev) => {
        // Only roll over if the player is viewing "today" (not an archive day).
        if (viewingTodayRef.current && prev !== nowDate && prev === prevDate(nowDate)) {
          setSummary(loadDailySummary(nowDate));
          setStreaks(loadStreaks(nowDate));
          return nowDate;
        }
        return prev;
      });
    }, 1000);
    return () => clearInterval(id);
  }, []);

  const mergeSummaryFromServerProgress = (day: DailyPayload, localSummary: DailyResultsSummary): DailyResultsSummary => {
    const next: DailyResultsSummary = { ...localSummary };
    const prog = day.progress || {};
    for (const [k, p] of Object.entries(prog)) {
      if (p.status !== 'won' && p.status !== 'lost') continue;
      if (next[k as GameKey]) continue;
      const st = p.state || {};
      if (k === 'frame' || k === 'blur') {
        const guesses = Array.isArray(st.guesses) ? st.guesses.length : (p.score || p.maxScore);
        next[k] = { status: p.status, guesses, max: k === 'frame' ? (p.maxScore || 7) : 6 };
      } else if (k === 'boxoffice') {
        next.boxoffice = { status: p.status, score: p.score, max: p.maxScore || 5 };
      } else if (k === 'trivia' || k === 'quote') {
        next[k] = { status: p.status, score: p.score, max: p.maxScore || (k === 'trivia' ? 10 : 5) };
      } else if (k === 'connections') {
        next.connections = { status: p.status, mistakes: st.mistakes ?? 0, solved: p.status === 'won' ? 4 : p.score };
      } else if (k === 'timeline') {
        const locked = Array.isArray(st.lockedPos) ? st.lockedPos.filter(Boolean).length : p.score;
        next.timeline = { status: p.status, attempts: st.attempts ?? 4, locked };
      }
    }
    return next;
  };

  useEffect(() => {
    if (route === 'admin') return;
    if (route === 'live') { let mounted=true; api<{user:PublicUser|null}>('/api/auth/me').then(r=>{if(mounted)setUser(r.user)}).catch(()=>{}); return ()=>{mounted=false}; }
    let active = true;
    (async () => {
      setLoading(true);
      setLoadErr('');
      try {
        const [cat, day, me] = await Promise.all([
          api<{ movies: CatalogMovie[]; characters: CatalogCharacter[] }>('/api/catalog'),
          api<DailyPayload>(`/api/daily?date=${dateStr}`),
          api<{ user: PublicUser | null; streaks: Record<string, any> }>(`/api/auth/me?date=${dateStr}`).catch(() => ({ user: null, streaks: {} })),
        ]);
        if (!active) return;
        setMovies(cat.movies || []);
        setCharacters(cat.characters || []);
        setDaily(day);
        const localSum = loadDailySummary(dateStr);
        const mergedSum = mergeSummaryFromServerProgress(day, localSum);
        setSummary(mergedSum);
        if (Object.keys(mergedSum).length > Object.keys(localSum).length) {
          saveDailySummary(dateStr, mergedSum);
        }
        if (me.user) {
          setUser(me.user);
          const local = loadStreaks(dateStr);
          const merged: Record<string, StreakEntry> = { ...local };
          for (const [k, s] of Object.entries(me.streaks || {})) {
            const srvEntry = normalizeStreak({
              current: s.current_streak || 0,
              best: s.best_streak || 0,
              lastDate: s.last_played_date || null,
              played: s.total_played || 0,
              won: s.total_won || 0,
            }, dateStr);
            const locEntry = local[k];
            merged[k] = {
              current: Math.max(locEntry?.current || 0, srvEntry.current),
              best: Math.max(locEntry?.best || 0, srvEntry.best),
              lastDate: (srvEntry.lastDate && (!locEntry?.lastDate || srvEntry.lastDate > locEntry.lastDate))
                ? srvEntry.lastDate
                : (locEntry?.lastDate || null),
              played: Math.max(locEntry?.played || 0, srvEntry.played),
              won: Math.max(locEntry?.won || 0, srvEntry.won),
            };
          }
          setStreaks(merged);
          saveStreaks(merged);
        }
      } catch (e: any) {
        if (active) setLoadErr(e.message || 'Could not load today’s puzzles. Please refresh and try again.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [dateStr, route, reload]);

  const loadUnlimited = useCallback(async (game: GameKey, exclude?: string, force = false) => {
    const requestId = ++unlimitedLoadId.current;
    const today = getLocalToday();
    const cached = unlimitedCache.current[game] || (game === 'frame' ? loadFrameRound() : null);
    setLoadErr('');
    if (!force && cached && (game !== 'frame' || cached.frameDate === today)) {
      unlimitedCache.current[game] = cached;
      setUnlimitedData(cached);
      return;
    }
    setUnlimitedData(null);
    try {
      const previous = exclude || cached?.stateToken || cached?.puzzleId;
      const q = previous ? `&exclude=${encodeURIComponent(previous)}` : '';
      const data = await api<any>(`/api/unlimited/new?game=${game}&date=${today}${q}`);
      if (requestId !== unlimitedLoadId.current) return;
      const entry = { game, ...data, ...(game === 'frame' ? { frameDate: today } : {}) };
      unlimitedCache.current[game] = entry;
      if (game === 'frame') saveFrameRound(entry);
      setUnlimitedData(entry);
    } catch (e: any) {
      if (requestId === unlimitedLoadId.current) setLoadErr(e.message || 'Could not load unlimited puzzle.');
    }
  }, []);

  const newUnlimitedRound = useCallback((game: GameKey) => {
    const current = unlimitedCache.current[game];
    loadUnlimited(game, current?.stateToken || current?.puzzleId, true);
  }, [loadUnlimited]);

  const recordUnlimitedResult = useCallback((game: GameKey, won: boolean) => {
    const roundKey = `${game}:${unlimitedCache.current[game]?.stateToken || unlimitedCache.current[game]?.puzzleId || ''}`;
    if (unlimitedCounted.current.has(roundKey)) return;
    unlimitedCounted.current.add(roundKey);
    setUnlimitedTally((prev) => {
      const cur = prev[game] || { played: 0, won: 0 };
      return { ...prev, [game]: { played: cur.played + 1, won: cur.won + (won ? 1 : 0) } };
    });
  }, []);

  useEffect(() => {
    if (route === 'unlimited') loadUnlimited(activeGame);
    return () => { unlimitedLoadId.current++; };
  }, [route, activeGame, dateStr, loadUnlimited]);

  const selectGame = useCallback((target: GameKey, shouldScroll = false) => {
    const curIdx = GAME_META.findIndex((g) => g.key === activeGame);
    const nextIdx = GAME_META.findIndex((g) => g.key === target);
    if (nextIdx !== curIdx) {
      setTransitionDir(nextIdx > curIdx ? 'next' : 'prev');
    }
    setActiveGame(target);
    const path = pathFor(route === 'admin' || route === 'archive' || route === 'live' ? 'daily' : route, target, activeBonus, dateStr);
    if (window.location.pathname !== path) window.history.pushState({}, '', path);
    if (shouldScroll) {
      requestAnimationFrame(() => {
        stageAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  }, [activeGame, route, activeBonus, dateStr]);

  const completedCount = GAME_META.filter((g) => Boolean(summary[g.key])).length;
  const allDone = route === 'daily' && completedCount === GAME_META.length;

  /** Prefer the next unplayed game in Daily mode; fall back to cycling sequentially */
  const getNextGameMeta = useCallback((current: GameKey): GameMeta => {
    const curIdx = GAME_META.findIndex((g) => g.key === current);
    if (route === 'daily') {
      for (let offset = 1; offset < GAME_META.length; offset++) {
        const candidate = GAME_META[(curIdx + offset) % GAME_META.length];
        if (!summary[candidate.key]) return candidate;
      }
    }
    return GAME_META[(curIdx + 1) % GAME_META.length];
  }, [route, summary]);

  const goNextGame = useCallback((current: GameKey) => {
    const next = getNextGameMeta(current);
    selectGame(next.key, true);
  }, [getNextGameMeta, selectGame]);

  const handleBragFull = useCallback(() => {
    chatboxRef.current?.triggerBrag();
  }, []);

  const inProgressKeys = useMemo(() => {
    const set = new Set<GameKey>();
    if (route !== 'daily') return set;
    for (const { key } of GAME_META) {
      if (summary[key]) continue;
      const st = loadDailyState<any>(dateStr, key) || daily?.progress?.[key]?.state;
      if (!st) continue;
      if (key === 'frame' || key === 'blur') {
        if (Array.isArray(st.guesses) && st.guesses.length > 0) set.add(key);
      } else if (key === 'boxoffice') {
        if (Array.isArray(st.results) && st.results.length > 0) set.add(key);
      } else if (key === 'trivia' || key === 'quote') {
        if (st.answers && Object.keys(st.answers).length > 0) set.add(key);
      } else if (key === 'connections') {
        if ((Array.isArray(st.solved) && st.solved.length > 0) || (st.mistakes || 0) > 0) set.add(key);
      } else if (key === 'timeline') {
        if ((st.attempts || 0) > 0) set.add(key);
      }
    }
    return set;
  }, [route, summary, dateStr, daily, activeGame]);

  const finishDailyGame = async (key: GameKey, res: any, stateObj: any, status: 'won' | 'lost', score: number, maxScore: number) => {
    const nextSummary = saveDailySummary(dateStr, { [key]: res });
    setSummary(nextSummary);
    recordGuessDist(key, status === 'won', res.guesses || score);
    let nextStreaks = streaks;
    if (dateStr === getLocalToday()) {
      nextStreaks = recordLocalStreak(key, dateStr, status === 'won');
      // Overall Gauntlet: recorded once all 7 are finished; won at 4+ game wins.
      nextStreaks = recordOverallGauntlet(dateStr, nextSummary) || nextStreaks;
      setStreaks(nextStreaks);
    }
    if (user) {
      try {
        const srv = await api<{ streaks: Record<string, any> }>('/api/daily/complete', {
          method: 'POST',
          body: JSON.stringify({ date: dateStr, game: key, status, state: stateObj, score, maxScore }),
        });
        if (srv.streaks) {
          const updated: Record<string, StreakEntry> = { ...nextStreaks };
          for (const [k, s] of Object.entries(srv.streaks)) {
            updated[k] = normalizeStreak({
              current: s.current_streak,
              best: s.best_streak,
              lastDate: s.last_played_date,
              played: s.total_played,
              won: s.total_won,
            }, dateStr);
          }
          setStreaks(updated);
          saveStreaks(updated);
        }
      } catch (e: any) {
        setLoadErr(`Saved locally, but cloud sync failed: ${e.message}`);
      }
    }
  };

  const logout = async () => {
    await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setUser(null);
  };

  const overallStreak = streaks.overall?.current || 0;

  const badgeForGame = (k: GameKey): GameBadgeState => {
    if (route === 'unlimited') {
      const t = unlimitedTally[k];
      return { text: t ? `${t.won}/${t.played} won` : 'Endless', status: 'unplayed' };
    }
    const s = summary[k];
    if (!s) return { text: 'Play', status: 'unplayed' };
    if (k === 'boxoffice') {
      const r = s as { status: 'won' | 'lost'; score: number; max: number };
      return { text: `${r.score}/${r.max} duels`, status: r.status };
    }
    if (k === 'blur') {
      const r = s as { status: 'won' | 'lost'; guesses: number; max: number };
      return { text: r.status === 'won' ? `${r.guesses} tries` : 'gave up', status: r.status };
    }
    if (k === 'frame') {
      const r = s as { status: 'won' | 'lost'; guesses: number; max: number };
      return { text: r.status === 'won' ? `${r.guesses}/${r.max}` : `X/${r.max}`, status: r.status };
    }
    if (k === 'trivia' || k === 'quote') {
      const r = s as { status: 'won' | 'lost'; score: number; max: number };
      return { text: `${r.score}/${r.max}`, status: r.status };
    }
    if (k === 'connections') {
      const r = s as { status: 'won' | 'lost'; mistakes: number; solved: number };
      return { text: `${r.solved}/4 groups`, status: r.status };
    }
    const r = s as { status: 'won' | 'lost'; attempts: number; locked: number };
    return { text: r.status === 'won' ? `${r.attempts}/4 att.` : `${r.locked}/5 locked`, status: r.status };
  };

  const restored = (k: GameKey) => daily?.progress?.[k]?.state || null;
  const activeMeta = GAME_META_MAP[activeGame];
  const nextMeta = getNextGameMeta(activeGame);

  return (
    <>
      <header className="site-header">
        <div className="header-inner">
          <button
            type="button"
            className="brand"
            onClick={() => navigate('daily', GAME_META.find(g=>!summary[g.key])?.key || activeGame, activeBonus, getLocalToday())}
            style={{ background: 'none', border: 'none', color: 'inherit', padding: 0, cursor: 'pointer', textAlign: 'left' }}
          >
            <div className="brand-mark">
              <BrandMarkIcon size={24} />
            </div>
            <div className="brand-text">
              <div className="brand-title">Arcade <span>616</span></div>
              <div className="brand-sub">The Daily Gauntlet · Marvel Fan Games</div>
            </div>
          </button>

          <nav className="nav-tabs" aria-label="Main navigation">
            <button type="button" className={`nav-tab ${route === 'daily' ? 'active' : ''}`} onClick={() => navigate('daily', activeGame, activeBonus, getLocalToday())}>
              <CalendarIcon size={14} /> Daily
            </button>
            <button type="button" className={`nav-tab ${route === 'unlimited' ? 'active' : ''}`} onClick={() => navigate('unlimited')}>
              <InfinityNavIcon size={15} /> Unlimited
            </button>
            <a className="nav-tab incursion-nav" href="/incursion">Incursion</a>
            <button type="button" className={`nav-tab live-nav ${route === 'live' ? 'active' : ''}`} onClick={() => navigate('live')}>⚡ Live {waiting>0&&route!=='live'?<span className="live-nav-count">{waiting}</span>:null}</button>
            <button type="button" className={`nav-tab ${route === 'bonus' ? 'active' : ''}`} onClick={() => navigate('bonus')}>
              <SparklesIcon size={14} /> Bonus
            </button>
          </nav>

          <div className="header-actions">
            <button type="button" className="streak-pill" onClick={() => setShowStreaks(true)} title="Gauntlet day streak: finish all 7 Daily games and win 4+ to extend it. Tap for stats & guide." aria-label={`Gauntlet day streak ${overallStreak} days. Finish all 7 Daily games and win at least 4 to extend it. Open stats and guide`}>
              <StreakFlameIcon size={14} /> {overallStreak}<span className="streak-pill-label"> day streak</span>
            </button>
            <button type="button" className="btn btn-ghost btn-sm icon-btn" onClick={() => setShowStreaks(true)} aria-label="How to play and stats">
              <HelpIcon size={15} />
            </button>
            {user ? (
              <div className="account-menu-wrap">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  aria-haspopup="menu"
                  aria-expanded={showAccountMenu}
                  onClick={() => setShowAccountMenu((v) => !v)}
                >
                  {user.username} ▾
                </button>
                {showAccountMenu && (
                  <div className="account-menu" role="menu">
                    <div className="account-menu-head">
                      <strong>{user.username}</strong>
                      <span>Streaks sync to this account. No email on file — a forgotten password can&apos;t be reset.</span>
                    </div>
                    <button type="button" role="menuitem" className="account-menu-item" onClick={() => { setShowAccountMenu(false); setShowStreaks(true); }}>
                      Stats &amp; guide
                    </button>
                    <button type="button" role="menuitem" className="account-menu-item danger" onClick={() => { setShowAccountMenu(false); logout(); }}>
                      <LogOutIcon size={13} /> Sign out
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowAuth(true)}>
                <UserPlusIcon size={14} /> Sign Up
              </button>
            )}
          </div>
        </div>
      </header>

      {route === 'admin' ? (
        <AdminPage onBack={() => navigate('daily')} />
      ) : route === 'live' ? (
        <main className="container"><LiveGauntlet key={user?.id||'guest'} onBack={()=>navigate('daily',activeGame,activeBonus,getLocalToday())}/></main>
      ) : (
        <main className="container">
          <button className="live-invite" type="button" onClick={()=>navigate('live')}><span className="live-invite-mark">⚡</span><span><strong>Gauntlet Mode</strong><small>{waiting>0?waiting+' challenger'+(waiting===1?'':'s')+' waiting for you':'Live Marvel trivia · 5 players · 10 questions'}</small></span><b>JOIN →</b></button>
          <section className="gauntlet-banner multiverse-banner" aria-label="Arcade 616 — Play across the multiverse">
            <MultiversePlanet />
            <div className="gauntlet-banner-copy">
              <div className="gauntlet-banner-eyebrow">ARCADE 616 / EARTH-616</div>
              <h1 className="gauntlet-banner-title">Play Across the <span>Multiverse</span></h1>
              <p className="gauntlet-banner-tag">The Daily Gauntlet · 7 Marvel fan games · New every day</p>
              <div className="gauntlet-banner-meta">
                {route === 'daily' ? (
                  <>
                    <span className="day-badge">Day #{dayNumberForDate(dateStr)} • {dateStr}{dateStr !== getLocalToday() ? ' • Archive' : ''}</span>
                    {dateStr === getLocalToday()
                      ? <span>Next reset in <strong>{countdown}</strong></span>
                      : <span>Archive day — streaks don&apos;t change</span>}
                  </>
                ) : route === 'archive' ? (
                  <>
                    <span className="day-badge badge-unlimited">Past Days Archive</span>
                    <span>Every Gauntlet since Day #1 · Archive days don&apos;t change streaks</span>
                  </>
                ) : route === 'unlimited' ? (
                  <>
                    <span className="day-badge badge-unlimited">Unlimited Arcade</span>
                    <span>Endless rounds, never today&apos;s Daily puzzle · No streak impact</span>
                  </>
                ) : (
                  <>
                    <span className="day-badge badge-unlimited">Bonus Games</span>
                    <span>Extra mini-games · No streak impact</span>
                  </>
                )}
              </div>
              <p className="gauntlet-banner-how">
                <strong>Daily</strong> is today&apos;s 7-game Gauntlet (win 4+ to extend your day streak).{' '}
                <strong>Unlimited</strong> is endless practice. <strong>Bonus</strong> is extra mini-games.
              </p>
            </div>
            <div className="gauntlet-banner-side">
              {route === 'daily' && !allDone && (
                <button type="button" className="btn btn-gold gauntlet-play-btn" onClick={() => selectGame(GAME_META.find(g=>!summary[g.key])?.key || activeGame, true)}>
                  ▶ Play {GAME_META.find(g=>!summary[g.key])?.shortLabel || activeMeta.shortLabel}
                </button>
              )}
              {route === 'daily' && (
                <button type="button" className="archive-link" onClick={() => navigate('archive')}>
                  Browse past days →
                </button>
              )}
              {route === 'daily' && (
                <label className="archive-picker">
                  <span>Past days</span>
                  <input
                    type="date"
                    value={dateStr}
                    min="2026-12-24"
                    max={getLocalToday()}
                    aria-label="Play a past day from the archive"
                    onChange={(e) => { if (e.target.value) navigate('daily', activeGame, activeBonus, e.target.value); }}
                  />
                </label>
              )}
            </div>
          </section>

          {allDone && (
            <GauntletCompleteBanner
              dayNumber={dayNumberForDate(dateStr)}
              summary={summary}
              overallStreak={overallStreak}
              onBragFull={handleBragFull}
            />
          )}

          {route === 'archive' ? null : route === 'bonus' ? (
            <>
              <div className="bonus-grid" role="tablist" aria-label="Bonus games">
                {BONUS_META.map((b) => {
                  const BIcon = b.Icon;
                  return (
                    <button
                      key={b.key}
                      type="button"
                      role="tab"
                      aria-selected={activeBonus === b.key}
                      className={`bonus-card ${activeBonus === b.key ? 'active' : ''}`}
                      style={{ '--pill-accent': b.accent } as React.CSSProperties}
                      onClick={() => navigate('bonus', activeGame, b.key, dateStr)}
                    >
                      <BIcon size={22} accent={b.accent} />
                      <strong>{b.label}</strong>
                      <span>{b.desc}</span>
                    </button>
                  );
                })}
              </div>
              <BonusGame key={activeBonus} game={activeBonus} />
            </>
          ) : (
            <>
              <div ref={stageAnchorRef} className="stage-anchor" />
              <GameStepper
                route={route}
                activeGame={activeGame}
                completedCount={completedCount}
                inProgressKeys={inProgressKeys}
                badgeForGame={badgeForGame}
                onSelect={(k) => selectGame(k, false)}
              />
            </>
          )}

          {loadErr && route !== 'archive' && (
            <div role="alert" className="alert-banner">
              {loadErr} <button className="btn btn-ghost btn-sm" onClick={()=>route==='unlimited'?loadUnlimited(activeGame,undefined,true):setReload(r=>r+1)}>Retry</button>
            </div>
          )}

          {route === 'archive' ? (
            <section className="card archive-card" aria-label="Cerebro past days archive">
              <h2 className="game-title">Cerebro Archive</h2>
              <p className="game-desc">
                Replay any Daily Gauntlet since Day #1 (2026-12-24). Archive days are for fun and
                bragging rights — they never change your streaks.
              </p>
              <div className="archive-list">
                {archiveDates().map((d) => (
                  <div key={d} className="archive-day">
                    <div className="archive-day-head">
                      <strong>Day #{dayNumberForDate(d)}</strong>
                      <span>{d}{d === getLocalToday() ? ' · Today' : ''}</span>
                    </div>
                    <div className="archive-day-games">
                      {GAME_META.map((g) => (
                        <button
                          key={g.key}
                          type="button"
                          className="archive-game-link"
                          style={{ '--pill-accent': g.accent } as React.CSSProperties}
                          onClick={() => navigate('daily', g.key, activeBonus, d)}
                        >
                          {g.shortLabel}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ) : route === 'bonus' ? null : loading ? (
            <div className="card game-card loading-card" style={{ '--game-accent': activeMeta.accent, '--game-accent-soft': activeMeta.accentSoft } as React.CSSProperties}>
              <div className="loading-orb">
                <activeMeta.Icon size={28} accent={activeMeta.accent} />
              </div>
              <div>Assembling {route === 'unlimited' ? 'an endless round' : 'today’s challenges'}...</div>
            </div>
          ) : (
            <div
              key={`${route}-${activeGame}-${dateStr}`}
              id="game-panel"
              role="tabpanel"
              aria-labelledby={`game-tab-${activeGame}`}
              className={`game-stage slide-${transitionDir}`}
            >
              {route === 'daily' && daily ? (
                <>
                  {activeGame === 'frame' && daily.frame && (
                    <FrameGame
                      mode="daily"
                      dateStr={dateStr}
                      dayNumber={dayNumberForDate(dateStr)}
                      movies={movies}
                      initialData={daily.frame}
                      restoredState={restored('frame')}
                      onComplete={(r, st) => finishDailyGame('frame', r, st, r.status, r.status === 'won' ? r.guesses : 0, r.max)}
                      onNextGame={() => goNextGame('frame')}
                      nextGame={nextMeta}
                      allDone={allDone}
                      onBragFull={handleBragFull}
                    />
                  )}
                  {activeGame === 'blur' && daily.blur && (
                    <HeroRevealGame
                      variant="blur"
                      mode="daily"
                      dateStr={dateStr}
                      dayNumber={dayNumberForDate(dateStr)}
                      characters={characters}
                      initialData={daily.blur}
                      restoredState={restored('blur')}
                      onComplete={(r, st) => finishDailyGame('blur', r, st, r.status, r.guesses, r.max)}
                      onNextGame={() => goNextGame('blur')}
                      nextGame={nextMeta}
                      allDone={allDone}
                      onBragFull={handleBragFull}
                    />
                  )}
                  {activeGame === 'boxoffice' && daily.boxoffice && (
                    <BoxOfficeGame
                      mode="daily"
                      dateStr={dateStr}
                      dayNumber={dayNumberForDate(dateStr)}
                      initialData={daily.boxoffice}
                      restoredState={restored('boxoffice')}
                      onComplete={(r, st) => finishDailyGame('boxoffice', r, st, r.status, r.score, r.max)}
                      onNextGame={() => goNextGame('boxoffice')}
                      nextGame={nextMeta}
                      allDone={allDone}
                      onBragFull={handleBragFull}
                    />
                  )}
                  {activeGame === 'trivia' && (
                    <TriviaGame
                      mode="daily"
                      dateStr={dateStr}
                      dayNumber={dayNumberForDate(dateStr)}
                      questions={daily.trivia}
                      stateToken={daily.triviaStateToken}
                      restoredState={restored('trivia')}
                      onComplete={(r, st) => finishDailyGame('trivia', r, st, r.status, r.score, r.max)}
                      onNextGame={() => goNextGame('trivia')}
                      nextGame={nextMeta}
                      allDone={allDone}
                      onBragFull={handleBragFull}
                    />
                  )}
                  {activeGame === 'quote' && (
                    <QuoteGame
                      mode="daily"
                      dateStr={dateStr}
                      dayNumber={dayNumberForDate(dateStr)}
                      quotes={daily.quotes}
                      stateToken={daily.quoteStateToken}
                      restoredState={restored('quote')}
                      onComplete={(r, st) => finishDailyGame('quote', r, st, r.status, r.score, r.max)}
                      onNextGame={() => goNextGame('quote')}
                      nextGame={nextMeta}
                      allDone={allDone}
                      onBragFull={handleBragFull}
                    />
                  )}
                  {activeGame === 'connections' && daily.connections && (
                    <ConnectionsGame
                      mode="daily"
                      dateStr={dateStr}
                      dayNumber={dayNumberForDate(dateStr)}
                      initialData={daily.connections}
                      restoredState={restored('connections')}
                      onComplete={(r, st) => finishDailyGame('connections', r, st, r.status, r.solved, 4)}
                      onNextGame={() => goNextGame('connections')}
                      nextGame={nextMeta}
                      allDone={allDone}
                      onBragFull={handleBragFull}
                    />
                  )}
                  {activeGame === 'timeline' && daily.timeline && (
                    <TimelineGame
                      mode="daily"
                      dateStr={dateStr}
                      dayNumber={dayNumberForDate(dateStr)}
                      initialData={daily.timeline}
                      restoredState={restored('timeline')}
                      onComplete={(r, st) => finishDailyGame('timeline', r, st, r.status, r.locked, 5)}
                      onNextGame={() => goNextGame('timeline')}
                      nextGame={nextMeta}
                      allDone={allDone}
                      onBragFull={handleBragFull}
                    />
                  )}
                </>
              ) : route === 'unlimited' ? (
                !unlimitedData || unlimitedData.game !== activeGame ? (
                  <div className="card game-card loading-card" style={{ '--game-accent': activeMeta.accent, '--game-accent-soft': activeMeta.accentSoft } as React.CSSProperties}>
                    <div className="loading-orb">
                      <activeMeta.Icon size={28} accent={activeMeta.accent} />
                    </div>
                    <div>Loading random {activeMeta.label}...</div>
                  </div>
                ) : (
                  <>
                    {activeGame === 'frame' && (
                      <FrameGame key={unlimitedData.stateToken} mode="unlimited" dateStr={dateStr} movies={movies} initialData={unlimitedData}
                        onNewRound={() => newUnlimitedRound('frame')}
                        onComplete={(r) => recordUnlimitedResult('frame', r.status === 'won')} />
                    )}
                    {activeGame === 'blur' && (
                      <HeroRevealGame variant="blur" mode="unlimited" dateStr={dateStr} characters={characters} initialData={unlimitedData}
                        onNewRound={() => newUnlimitedRound('blur')}
                        onComplete={(r) => recordUnlimitedResult('blur', r.status === 'won')} />
                    )}
                    {activeGame === 'boxoffice' && (
                      <BoxOfficeGame mode="unlimited" dateStr={dateStr} initialData={unlimitedData}
                        onNewRound={() => newUnlimitedRound('boxoffice')}
                        onComplete={(r) => recordUnlimitedResult('boxoffice', r.status === 'won')} />
                    )}
                    {activeGame === 'trivia' && (
                      <TriviaGame mode="unlimited" dateStr={dateStr} questions={unlimitedData.questions || []}
                        stateToken={unlimitedData.stateToken} puzzleId={unlimitedData.puzzleId}
                        onNewRound={() => newUnlimitedRound('trivia')}
                        onComplete={(r) => recordUnlimitedResult('trivia', r.status === 'won')} />
                    )}
                    {activeGame === 'quote' && (
                      <QuoteGame mode="unlimited" dateStr={dateStr} quotes={unlimitedData.quotes || []}
                        stateToken={unlimitedData.stateToken} puzzleId={unlimitedData.puzzleId}
                        onNewRound={() => newUnlimitedRound('quote')}
                        onComplete={(r) => recordUnlimitedResult('quote', r.status === 'won')} />
                    )}
                    {activeGame === 'connections' && (
                      <ConnectionsGame mode="unlimited" dateStr={dateStr} initialData={unlimitedData}
                        onNewRound={() => newUnlimitedRound('connections')}
                        onComplete={(r) => recordUnlimitedResult('connections', r.status === 'won')} />
                    )}
                    {activeGame === 'timeline' && (
                      <TimelineGame mode="unlimited" dateStr={dateStr} initialData={unlimitedData}
                        onNewRound={() => newUnlimitedRound('timeline')}
                        onComplete={(r) => recordUnlimitedResult('timeline', r.status === 'won')} />
                    )}
                  </>
                )
              ) : null}
            </div>
          )}

          {(route === 'daily' || route === 'unlimited') && (
            <PrevNextBar
              activeGame={activeGame}
              route={route}
              onSelect={(k) => selectGame(k, true)}
            />
          )}

          {route === 'daily' && (
            <BragChatbox
              ref={chatboxRef}
              dayNumber={dayNumberForDate(dateStr)}
              dateStr={dateStr}
              summary={summary}
              overallStreak={overallStreak}
              user={user}
            />
          )}

          <footer className="footer">
            <div>
              <strong>Arcade 616</strong> (formerly Assemble Daily) — Unofficial fan-made Marvel trivia &amp; guessing arcade.
              Not affiliated with Marvel Studios or Disney.
            </div>
            <nav className="footer-links" aria-label="About and privacy">
              <a href="/archive" onClick={(e) => { e.preventDefault(); navigate('archive'); }}>Past days</a>
              <a href="/bonus" onClick={(e) => { e.preventDefault(); navigate('bonus'); }}>Bonus games</a>
              <button type="button" onClick={() => setShowStreaks(true)}>How to play &amp; streak rules</button>
            </nav>
            <p className="footer-privacy">
              <strong>About &amp; privacy:</strong> Accounts are username + password only (no email, so no
              password reset) and exist to sync streaks. Guest brags post under the alias you type.
              Game progress is stored in your browser; signed-in progress and chat messages are stored
              on the server. No ads, no tracking pixels, no selling data.
            </p>
          </footer>
        </main>
      )}

      {showAuth && <AuthModal onClose={() => setShowAuth(false)} onSuccess={(u) => setUser(u)} />}
      {showStreaks && <StreaksModal streaks={streaks} onClose={() => setShowStreaks(false)} />}
    </>
  );
}
