import React, { useEffect, useState, useCallback } from 'react';
import {
  Film, Eye, ZoomIn, Brain, MessageSquareQuote, Grid3X3, Clock,
  Flame, Infinity as InfinityIcon, Calendar, Shield, LogOut, UserPlus
} from 'lucide-react';
import { api, setStoredToken } from './lib/api';
import {
  getLocalToday, loadStreaks, recordLocalStreak, loadDailySummary, saveDailySummary,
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

export default function App() {
  const [route, setRoute] = useState<Route>(initialRoute);
  const [activeGame, setActiveGame] = useState<GameKey>('frame');
  const [dateStr] = useState(getLocalToday);
  const [movies, setMovies] = useState<CatalogMovie[]>([]);
  const [characters, setCharacters] = useState<CatalogCharacter[]>([]);
  const [daily, setDaily] = useState<DailyPayload | null>(null);
  const [unlimitedData, setUnlimitedData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [streaks, setStreaks] = useState<Record<string, StreakEntry>>(loadStreaks);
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

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const [cat, day, me] = await Promise.all([
          api<{ movies: CatalogMovie[]; characters: CatalogCharacter[] }>('/api/catalog'),
          api<DailyPayload>(`/api/daily?date=${dateStr}`),
          api<{ user: PublicUser | null; streaks: Record<string, any> }>('/api/auth/me').catch(() => ({ user: null, streaks: {} })),
        ]);
        setMovies(cat.movies || []);
        setCharacters(cat.characters || []);
        setDaily(day);
        if (me.user) {
          setUser(me.user);
          // Merge server streaks cleanly
          const local = loadStreaks();
          const merged: Record<string, StreakEntry> = { ...local };
          for (const [k, s] of Object.entries(me.streaks || {})) {
            merged[k] = {
              current: Math.max(local[k]?.current || 0, s.current_streak || 0),
              best: Math.max(local[k]?.best || 0, s.best_streak || 0),
              lastDate: s.last_played_date || local[k]?.lastDate || null,
              played: Math.max(local[k]?.played || 0, s.total_played || 0),
              won: Math.max(local[k]?.won || 0, s.total_won || 0),
            };
          }
          setStreaks(merged);
        }
      } finally {
        setLoading(false);
      }
    })();
  }, [dateStr]);

  const loadUnlimited = useCallback(async (game: GameKey, exclude?: string) => {
    setUnlimitedData(null);
    const q = exclude ? `&exclude=${encodeURIComponent(exclude)}` : '';
    const data = await api<any>(`/api/unlimited/new?game=${game}${q}`);
    setUnlimitedData({ game, ...data });
  }, []);

  useEffect(() => {
    if (route === 'unlimited') loadUnlimited(activeGame);
  }, [route, activeGame, loadUnlimited]);

  const finishDailyGame = async (key: GameKey, res: any, status: 'won' | 'lost', score: number, maxScore: number) => {
    const nextSummary = saveDailySummary(dateStr, { [key]: res });
    setSummary(nextSummary);
    let nextStreaks = recordLocalStreak(key, dateStr, status === 'won');
    nextStreaks = recordLocalStreak('overall', dateStr, true);
    setStreaks(nextStreaks);
    if (user) {
      try {
        const srv = await api<{ streaks: Record<string, any> }>('/api/daily/complete', {
          method: 'POST',
          body: JSON.stringify({ date: dateStr, game: key, status, score, maxScore }),
        });
        if (srv.streaks) {
          const updated: Record<string, StreakEntry> = { ...nextStreaks };
          for (const [k, s] of Object.entries(srv.streaks)) {
            updated[k] = { current: s.current_streak, best: s.best_streak, lastDate: s.last_played_date, played: s.total_played, won: s.total_won };
          }
          setStreaks(updated);
        }
      } catch {}
    }
  };

  const logout = async () => {
    await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setStoredToken(null);
    setUser(null);
  };

  const overallStreak = streaks.overall?.current || 0;

  const badgeForGame = (k: GameKey): { text: string; cls: string } => {
    const s = summary[k];
    if (!s) return { text: route === 'daily' ? 'Play' : 'Endless', cls: '' };
    if (k === 'frame' || k === 'blur' || k === 'zoom') {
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

  return (
    <>
      <header className="site-header">
        <div className="header-inner">
          <div className="brand" onClick={() => navigate('daily')}>
            <div className="brand-mark">A</div>
            <div className="brand-text">
              <div className="brand-title">Assemble <span>Daily</span></div>
              <div className="brand-sub">Marvel Fan Games Arcade</div>
            </div>
          </div>

          <nav className="nav-tabs" aria-label="Main navigation">
            <button type="button" className={`nav-tab ${route === 'daily' ? 'active' : ''}`} onClick={() => navigate('daily')}>
              <Calendar size={14} /> Daily
            </button>
            <button type="button" className={`nav-tab ${route === 'unlimited' ? 'active' : ''}`} onClick={() => navigate('unlimited')}>
              <InfinityIcon size={14} /> Unlimited
            </button>
            <button type="button" className={`nav-tab ${route === 'admin' ? 'active' : ''}`} onClick={() => navigate('admin')}>
              <Shield size={14} /> Admin
            </button>
          </nav>

          <div className="header-actions">
            <button type="button" className="streak-pill" onClick={() => setShowStreaks(true)} title="View all streaks">
              <Flame size={14} /> {overallStreak}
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
                  <span className="day-badge" style={{ background: 'var(--blue-soft)', color: '#93c5fd', borderColor: 'rgba(59,130,246,0.4)' }}>No Streak Impact</span>
                </>
              )}
            </h1>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              7 daily games • Rotates automatically for 739+ days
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
                  movies={movies}
                  initialData={daily.frame}
                  onComplete={(r) => finishDailyGame('frame', r, r.status, r.status === 'won' ? r.guesses : 0, r.max)}
                />
              )}
              {activeGame === 'blur' && daily.blur && (
                <HeroRevealGame
                  variant="blur"
                  mode="daily"
                  dateStr={dateStr}
                  characters={characters}
                  initialData={daily.blur}
                  onComplete={(r) => finishDailyGame('blur', r, r.status, r.status === 'won' ? r.guesses : 0, r.max)}
                />
              )}
              {activeGame === 'zoom' && daily.zoom && (
                <HeroRevealGame
                  variant="zoom"
                  mode="daily"
                  dateStr={dateStr}
                  characters={characters}
                  initialData={daily.zoom}
                  onComplete={(r) => finishDailyGame('zoom', r, r.status, r.status === 'won' ? r.guesses : 0, r.max)}
                />
              )}
              {activeGame === 'trivia' && (
                <TriviaGame
                  mode="daily"
                  dateStr={dateStr}
                  questions={daily.trivia}
                  onComplete={(r) => finishDailyGame('trivia', r, r.status, r.score, r.max)}
                />
              )}
              {activeGame === 'quote' && (
                <QuoteGame
                  mode="daily"
                  dateStr={dateStr}
                  quotes={daily.quotes}
                  onComplete={(r) => finishDailyGame('quote', r, r.status, r.score, r.max)}
                />
              )}
              {activeGame === 'connections' && daily.connections && (
                <ConnectionsGame
                  mode="daily"
                  dateStr={dateStr}
                  initialData={daily.connections}
                  onComplete={(r) => finishDailyGame('connections', r, r.status, r.solved, 4)}
                />
              )}
              {activeGame === 'timeline' && daily.timeline && (
                <TimelineGame
                  mode="daily"
                  dateStr={dateStr}
                  initialData={daily.timeline}
                  onComplete={(r) => finishDailyGame('timeline', r, r.status, r.locked, 5)}
                />
              )}
            </>
          ) : route === 'unlimited' ? (
            !unlimitedData || unlimitedData.game !== activeGame ? (
              <div className="card game-card" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 48 }}>
                Loading random round...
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
            <strong>Assemble Daily</strong> — Unofficial fan-made Marvel trivia & guessing arcade. Not affiliated with Marvel Studios or Disney.
          </footer>
        </main>
      )}

      {showAuth && <AuthModal onClose={() => setShowAuth(false)} onSuccess={(u) => setUser(u)} />}
      {showStreaks && <StreaksModal streaks={streaks} onClose={() => setShowStreaks(false)} />}
    </>
  );
}
