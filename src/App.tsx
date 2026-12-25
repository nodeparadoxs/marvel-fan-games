import React, { useEffect, useState, useCallback } from 'react';
import {
  Film, Eye, ZoomIn, Brain, MessageSquareQuote, Grid3X3, Clock,
  Flame, Infinity as InfinityIcon, Calendar, LogOut, UserPlus, HelpCircle
} from 'lucide-react';
import { api } from './lib/api';
import {
  getLocalToday, loadStreaks, saveStreaks, recordLocalStreak, recordGuessDist,
  loadDailySummary, saveDailySummary, normalizeStreak,
} from './lib/storage';
import type {
  GameKey, CatalogMovie, CatalogCharacter, DailyPayload, PublicUser, StreakEntry, DailyResultsSummary,
} from './lib/types';
import { BragChatbox } from './components/BragChatbox';
import { AuthModal } from './components/AuthModal';
import { StreaksModal } from './components/StreaksModal';
import { FrameGame } from './games/FrameGame';
import { HeroRevealGame } from './games/HeroRevealGame';
import { TriviaGame } from './games/TriviaGame';
import { QuoteGame } from './games/QuoteGame';
import { ConnectionsGame } from './games/ConnectionsGame';
import { TimelineGame } from './games/TimelineGame';
import { AdminPage } from './pages/AdminPage';

const GAMES: Array<{ key: GameKey; label: string; Icon: React.ComponentType<any> }> = [
  { key: 'frame', label: 'Frame Guess', Icon: Film },
  { key: 'blur', label: 'Blurry Hero', Icon: Eye },
  { key: 'zoom', label: 'Zoomed Hero', Icon: ZoomIn },
  { key: 'trivia', label: 'Trivia (10)', Icon: Brain },
  { key: 'quote', label: 'Quotes (5)', Icon: MessageSquareQuote },
  { key: 'connections', label: 'Assemble 4×4', Icon: Grid3X3 },
  { key: 'timeline', label: 'Timeline', Icon: Clock },
];

type Route = 'daily' | 'unlimited' | 'admin';

function initialRoute(): Route {
  const p = window.location.pathname;
  if (p.startsWith('/admin')) return 'admin';
  if (p.startsWith('/unlimited')) return 'unlimited';
  return 'daily';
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
  const [route, setRoute] = useState<Route>(initialRoute);
  const [activeGame, setActiveGame] = useState<GameKey>('frame');
  const [dateStr, setDateStr] = useState(getLocalToday);
  const [countdown, setCountdown] = useState(formatCountdownToMidnight);
  const [movies, setMovies] = useState<CatalogMovie[]>([]);
  const [characters, setCharacters] = useState<CatalogCharacter[]>([]);
  const [daily, setDaily] = useState<DailyPayload | null>(null);
  const [unlimitedData, setUnlimitedData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState('');
  const [user, setUser] = useState<PublicUser | null>(null);
  const [streaks, setStreaks] = useState<Record<string, StreakEntry>>(() => loadStreaks(getLocalToday()));
  const [summary, setSummary] = useState<DailyResultsSummary>(() => loadDailySummary(getLocalToday()));
  const [showAuth, setShowAuth] = useState(false);
  const [showStreaks, setShowStreaks] = useState(false);

  const navigate = (r: Route) => {
    setRoute(r);
    const path = r === 'admin' ? '/admin' : r === 'unlimited' ? '/unlimited' : '/';
    if (window.location.pathname !== path) window.history.pushState({}, '', path);
  };

  useEffect(() => {
    const onPop = () => setRoute(initialRoute());
    window.addEventListener('pop', onPop);
    return () => window.removeEventListener('pop', onPop);
  }, []);

  // Live countdown timer + automatic midnight date rollover
  useEffect(() => {
    const id = setInterval(() => {
      setCountdown(formatCountdownToMidnight());
      const nowDate = getLocalToday();
      setDateStr((prev) => {
        if (prev !== nowDate) {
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
      if (k === 'frame' || k === 'blur' || k === 'zoom') {
        const guesses = Array.isArray(st.guesses) ? st.guesses.length : (p.score || p.maxScore);
        next[k] = { status: p.status, guesses, max: p.maxScore || (k === 'frame' ? 7 : 6) };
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
  }, [dateStr, route]);

  const loadUnlimited = useCallback(async (game: GameKey, exclude?: string) => {
    setUnlimitedData(null);
    setLoadErr('');
    try {
      const q = exclude ? `&exclude=${encodeURIComponent(exclude)}` : '';
      const data = await api<any>(`/api/unlimited/new?game=${game}${q}`);
      setUnlimitedData({ game, ...data });
    } catch (e: any) {
      setLoadErr(e.message || 'Could not load unlimited puzzle.');
    }
  }, []);

  useEffect(() => {
    if (route === 'unlimited') loadUnlimited(activeGame);
  }, [route, activeGame, loadUnlimited]);

  const finishDailyGame = async (key: GameKey, res: any, stateObj: any, status: 'won' | 'lost', score: number, maxScore: number) => {
    const nextSummary = saveDailySummary(dateStr, { [key]: res });
    setSummary(nextSummary);
    recordGuessDist(key, status === 'won', res.guesses || score);
    let nextStreaks = recordLocalStreak(key, dateStr, status === 'won');
    // Only bump overall streak on a WIN (never on losses!)
    if (status === 'won') {
      nextStreaks = recordLocalStreak('overall', dateStr, true);
    }
    setStreaks(nextStreaks);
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

  const goNextGame = (current: GameKey) => {
    const idx = GAMES.findIndex((g) => g.key === current);
    const next = GAMES[(idx + 1) % GAMES.length];
    setActiveGame(next.key);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const logout = async () => {
    await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setUser(null);
  };

  const overallStreak = streaks.overall?.current || 0;

  const badgeForGame = (k: GameKey): { text: string; cls: string } => {
    const s = summary[k];
    if (!s) return { text: route === 'daily' ? 'Play' : 'Endless', cls: '' };
    if (k === 'blur') {
      const r = s as { status: 'won' | 'lost'; guesses: number; max: number };
      return { text: r.status === 'won' ? `${r.guesses} ${r.guesses === 1 ? 'try' : 'tries'}` : 'Gave up', cls: r.status };
    }
    if (k === 'frame' || k === 'zoom') {
      const r = s as { status: 'won' | 'lost'; guesses: number; max: number };
      return { text: r.status === 'won' ? `${r.guesses}/${r.max}` : `X/${r.max}`, cls: r.status };
    }
    if (k === 'trivia' || k === 'quote') {
      const r = s as { status: 'won' | 'lost'; score: number; max: number };
      return { text: `${r.score}/${r.max}`, cls: r.status };
    }
    if (k === 'connections') {
      const r = s as { status: 'won' | 'lost'; mistakes: number; solved: number };
      return { text: r.status === 'won' ? `✓ ${r.mistakes}m` : `${r.solved}/4`, cls: r.status };
    }
    const r = s as { status: 'won' | 'lost'; attempts: number; locked: number };
    return { text: r.status === 'won' ? `${r.attempts}/4` : `${r.locked}/5`, cls: r.status };
  };

  const restored = (k: GameKey) => daily?.progress?.[k]?.state || null;

  return (
    <>
      <header className="site-header">
        <div className="header-inner">
          <button
            type="button"
            className="brand"
            onClick={() => navigate('daily')}
            style={{ background: 'none', border: 'none', color: 'inherit', padding: 0, cursor: 'pointer', textAlign: 'left' }}
          >
            <div className="brand-mark">A</div>
            <div className="brand-text">
              <div className="brand-title">Assemble <span>Daily</span></div>
              <div className="brand-sub">Marvel Fan Games Arcade</div>
            </div>
          </button>

          <nav className="nav-tabs" aria-label="Main navigation">
            <button type="button" className={`nav-tab ${route === 'daily' ? 'active' : ''}`} onClick={() => navigate('daily')}>
              <Calendar size={14} /> Daily
            </button>
            <button type="button" className={`nav-tab ${route === 'unlimited' ? 'active' : ''}`} onClick={() => navigate('unlimited')}>
              <InfinityIcon size={14} /> Unlimited
            </button>
          </nav>

          <div className="header-actions">
            <button type="button" className="streak-pill" onClick={() => setShowStreaks(true)} title="Stats, streaks & how to play" aria-label={`Overall streak ${overallStreak}. Open stats and guide`}>
              <Flame size={14} /> {overallStreak}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowStreaks(true)} aria-label="How to play and stats">
              <HelpCircle size={14} />
            </button>
            {user ? (
              <button type="button" className="btn btn-ghost btn-sm" onClick={logout} title="Sign out">
                {user.username} <LogOut size={13} />
              </button>
            ) : (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowAuth(true)}>
                <UserPlus size={14} /> Sign Up
              </button>
            )}
          </div>
        </div>
      </header>

      {route === 'admin' ? (
        <AdminPage onBack={() => navigate('daily')} />
      ) : (
        <main className="container">
          {/* TOP BRAG CHATBOX */}
          <BragChatbox
            dayNumber={daily?.dayNumber || 1}
            dateStr={dateStr}
            summary={summary}
            overallStreak={overallStreak}
            user={user}
          />

          <div className="day-banner">
            <h1 className="day-title">
              {route === 'daily' ? (
                <>
                  Today&apos;s Gauntlet
                  <span className="day-badge">Day #{daily?.dayNumber || '—'} • {dateStr}</span>
                </>
              ) : (
                <>
                  Unlimited Arcade
                  <span className="day-badge" style={{ background: 'var(--blue-soft)', color: '#93c5fd', borderColor: 'rgba(59,130,246,0.4)' }}>Practice Mode</span>
                </>
              )}
            </h1>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {route === 'daily'
                ? <>Next reset in <strong style={{ color: 'var(--gold)' }}>{countdown}</strong> • 7 daily games</>
                : <>Endless random rounds across all 7 games • No streak impact</>}
            </div>
          </div>

          <div className="game-strip" role="tablist">
            {GAMES.map(({ key, label, Icon }) => {
              const badge = badgeForGame(key);
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={activeGame === key}
                  className={`game-pill ${activeGame === key ? 'active' : ''}`}
                  onClick={() => setActiveGame(key)}
                >
                  <Icon size={18} />
                  <span className="game-pill-label">{label}</span>
                  {route === 'daily' && (
                    <span className={`game-pill-status ${badge.cls}`}>{badge.text}</span>
                  )}
                </button>
              );
            })}
          </div>

          {loadErr && (
            <div role="alert" style={{ marginBottom: 14, padding: '10px 14px', borderRadius: 10, background: 'var(--red-soft)', border: '1px solid rgba(230,36,41,0.45)', color: '#ff8a8e', fontSize: 13 }}>
              {loadErr}
            </div>
          )}

          {loading ? (
            <div className="card game-card" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 48 }}>
              Assembling today&apos;s challenges...
            </div>
          ) : route === 'daily' && daily ? (
            <>
              {activeGame === 'frame' && daily.frame && (
                <FrameGame
                  mode="daily"
                  dateStr={dateStr}
                  dayNumber={daily.dayNumber}
                  movies={movies}
                  initialData={daily.frame}
                  restoredState={restored('frame')}
                  onComplete={(r, st) => finishDailyGame('frame', r, st, r.status, r.status === 'won' ? r.guesses : 0, r.max)}
                  onNextGame={() => goNextGame('frame')}
                />
              )}
              {activeGame === 'blur' && daily.blur && (
                <HeroRevealGame
                  variant="blur"
                  mode="daily"
                  dateStr={dateStr}
                  dayNumber={daily.dayNumber}
                  characters={characters}
                  initialData={daily.blur}
                  restoredState={restored('blur')}
                  onComplete={(r, st) => finishDailyGame('blur', r, st, r.status, r.status === 'won' ? r.guesses : 0, r.max)}
                  onNextGame={() => goNextGame('blur')}
                />
              )}
              {activeGame === 'zoom' && daily.zoom && (
                <HeroRevealGame
                  variant="zoom"
                  mode="daily"
                  dateStr={dateStr}
                  dayNumber={daily.dayNumber}
                  characters={characters}
                  initialData={daily.zoom}
                  restoredState={restored('zoom')}
                  onComplete={(r, st) => finishDailyGame('zoom', r, st, r.status, r.status === 'won' ? r.guesses : 0, r.max)}
                  onNextGame={() => goNextGame('zoom')}
                />
              )}
              {activeGame === 'trivia' && (
                <TriviaGame
                  mode="daily"
                  dateStr={dateStr}
                  dayNumber={daily.dayNumber}
                  questions={daily.trivia}
                  restoredState={restored('trivia')}
                  onComplete={(r, st) => finishDailyGame('trivia', r, st, r.status, r.score, r.max)}
                  onNextGame={() => goNextGame('trivia')}
                />
              )}
              {activeGame === 'quote' && (
                <QuoteGame
                  mode="daily"
                  dateStr={dateStr}
                  dayNumber={daily.dayNumber}
                  quotes={daily.quotes}
                  restoredState={restored('quote')}
                  onComplete={(r, st) => finishDailyGame('quote', r, st, r.status, r.score, r.max)}
                  onNextGame={() => goNextGame('quote')}
                />
              )}
              {activeGame === 'connections' && daily.connections && (
                <ConnectionsGame
                  mode="daily"
                  dateStr={dateStr}
                  dayNumber={daily.dayNumber}
                  initialData={daily.connections}
                  restoredState={restored('connections')}
                  onComplete={(r, st) => finishDailyGame('connections', r, st, r.status, r.solved, 4)}
                  onNextGame={() => goNextGame('connections')}
                />
              )}
              {activeGame === 'timeline' && daily.timeline && (
                <TimelineGame
                  mode="daily"
                  dateStr={dateStr}
                  dayNumber={daily.dayNumber}
                  initialData={daily.timeline}
                  restoredState={restored('timeline')}
                  onComplete={(r, st) => finishDailyGame('timeline', r, st, r.status, r.locked, 5)}
                  onNextGame={() => goNextGame('timeline')}
                />
              )}
            </>
          ) : route === 'unlimited' ? (
            !unlimitedData || unlimitedData.game !== activeGame ? (
              <div className="card game-card" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 48 }}>
                Loading random {GAMES.find((g) => g.key === activeGame)?.label}...
              </div>
            ) : (
              <>
                {activeGame === 'frame' && (
                  <FrameGame mode="unlimited" dateStr={dateStr} movies={movies} initialData={unlimitedData} onNewRound={() => loadUnlimited('frame', unlimitedData.puzzleId)} />
                )}
                {activeGame === 'blur' && (
                  <HeroRevealGame variant="blur" mode="unlimited" dateStr={dateStr} characters={characters} initialData={unlimitedData} onNewRound={() => loadUnlimited('blur', unlimitedData.puzzleId)} />
                )}
                {activeGame === 'zoom' && (
                  <HeroRevealGame variant="zoom" mode="unlimited" dateStr={dateStr} characters={characters} initialData={unlimitedData} onNewRound={() => loadUnlimited('zoom', unlimitedData.puzzleId)} />
                )}
                {activeGame === 'trivia' && (
                  <TriviaGame mode="unlimited" dateStr={dateStr} questions={unlimitedData.questions || []} onNewRound={() => loadUnlimited('trivia')} />
                )}
                {activeGame === 'quote' && (
                  <QuoteGame mode="unlimited" dateStr={dateStr} quotes={unlimitedData.quotes || []} onNewRound={() => loadUnlimited('quote')} />
                )}
                {activeGame === 'connections' && (
                  <ConnectionsGame mode="unlimited" dateStr={dateStr} initialData={unlimitedData} onNewRound={() => loadUnlimited('connections', unlimitedData.puzzleId)} />
                )}
                {activeGame === 'timeline' && (
                  <TimelineGame mode="unlimited" dateStr={dateStr} initialData={unlimitedData} onNewRound={() => loadUnlimited('timeline', unlimitedData.puzzleId)} />
                )}
              </>
            )
          ) : null}

          <footer className="footer">
            <strong>Assemble Daily</strong> — Unofficial fan-made Marvel trivia &amp; guessing arcade. Not affiliated with Marvel Studios or Disney.
          </footer>
        </main>
      )}

      {showAuth && <AuthModal onClose={() => setShowAuth(false)} onSuccess={(u) => setUser(u)} />}
      {showStreaks && <StreaksModal streaks={streaks} onClose={() => setShowStreaks(false)} />}
    </>
  );
}
