import React, { useState, useEffect } from 'react';
import { BoxOfficeIcon, ResetIcon, CopyIcon, CheckBadgeIcon, type GameMeta } from '../components/Icons';
import { NextGameButton } from '../components/GameFlow';
import { api } from '../lib/api';
import type { BoxOfficeMatchup } from '../lib/types';
import { loadDailyState, saveDailyState, buildGameShareText, confirmDiscardRound, loadUnlimitedState, saveUnlimitedState } from '../lib/storage';

interface DuelResult {
  index: number;
  picked: 0 | 1;
  correct: boolean;
  correctChoice: 0 | 1;
  grosses: [number, number];
}

interface BoxState {
  index: number;
  score: number;
  results: DuelResult[];
  status: 'playing' | 'won' | 'lost';
  stateToken?: string;
}

interface Props {
  mode: 'daily' | 'unlimited';
  dateStr: string;
  dayNumber?: number;
  initialData: { matchups: BoxOfficeMatchup[]; max: number; puzzleId?: string; stateToken?: string };
  restoredState?: BoxState | null;
  onComplete?: (res: { status: 'won' | 'lost'; score: number; max: number }, state: BoxState) => void;
  onNewRound?: () => void;
  onNextGame?: () => void;
  nextGame?: GameMeta | null;
  allDone?: boolean;
  onBragFull?: () => void;
}

const fmtGross = (m: number) => (m >= 1000 ? `$${(m / 1000).toFixed(2)}B` : `$${m}M`);

export function BoxOfficeGame({ mode, dateStr, dayNumber = 1, initialData, restoredState, onComplete, onNewRound, onNextGame, nextGame, allDone, onBragFull }: Props) {
  const max = initialData.max || initialData.matchups.length || 5;
  const roundKey = initialData.stateToken || initialData.puzzleId || '';

  const getInitial = (): BoxState => {
    if (mode === 'daily') {
      const saved = loadDailyState<BoxState>(dateStr, 'boxoffice') || (restoredState && Array.isArray(restoredState.results) ? restoredState : null);
      if (saved && (saved.stateToken || saved.status !== 'playing' || saved.results.length === 0)) {
        return { ...saved, stateToken: saved.stateToken || initialData.stateToken };
      }
      return { index: 0, score: 0, results: [], status: 'playing', stateToken: initialData.stateToken };
    }
    return loadUnlimitedState<BoxState>('boxoffice', roundKey) || { index: 0, score: 0, results: [], status: 'playing', stateToken: roundKey };
  };

  const [state, setState] = useState<BoxState>(getInitial);
  const [busy, setBusy] = useState(false);
  const [errMsg, setErrMsg] = useState('');
  const [copied, setCopied] = useState(false);
  const [revealed, setRevealed] = useState<DuelResult | null>(null);

  useEffect(() => {
    setState(getInitial());
    setErrMsg('');
    setCopied(false);
    setRevealed(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, dateStr, initialData.stateToken, initialData.puzzleId, restoredState?.status]);

  useEffect(() => { if (mode === 'unlimited') saveUnlimitedState('boxoffice', roundKey, state); }, [mode, roundKey, state]);

  const current = initialData.matchups[state.index];

  const pick = async (choice: 0 | 1) => {
    if (busy || revealed || state.status !== 'playing' || !current) return;
    setBusy(true);
    setErrMsg('');
    try {
      const endpoint = mode === 'daily' ? '/api/daily/guess' : '/api/unlimited/guess';
      const payload = mode === 'daily'
        ? { game: 'boxoffice', date: dateStr, choice, stateToken: state.stateToken }
        : { game: 'boxoffice', puzzleId: state.stateToken, stateToken: state.stateToken, choice };
      const res = await api<any>(endpoint, { method: 'POST', body: JSON.stringify(payload) });
      const result: DuelResult = {
        index: state.index,
        picked: choice,
        correct: res.correct,
        correctChoice: res.correctChoice,
        grosses: res.grosses,
      };
      const results = [...state.results, result];
      const finished = Boolean(res.finished);
      const next: BoxState = {
        index: finished ? state.index : state.index + 1,
        score: res.score,
        results,
        status: finished ? (res.score >= 3 ? 'won' : 'lost') : 'playing',
        stateToken: res.stateToken || state.stateToken,
      };
      setRevealed(result);
      // Brief reveal of both grosses before advancing.
      setTimeout(() => {
        setState(next);
        setRevealed(null);
        if (mode === 'daily') saveDailyState(dateStr, 'boxoffice', next);
        if (finished && onComplete) {
          onComplete({ status: next.status as 'won' | 'lost', score: res.score, max }, next);
        }
      }, 1400);
    } catch (e: any) {
      setErrMsg(e.message || 'Could not check that duel. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const copyShare = async () => {
    const text = buildGameShareText('boxoffice', dayNumber, dateStr, { score: state.score, max });
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  const displayMatchup = revealed ? initialData.matchups[revealed.index] : current;

  return (
    <div className="card game-card" style={{ '--game-accent': '#3b82f6', '--game-accent-soft': 'rgba(59, 130, 246, 0.16)' } as React.CSSProperties}>
      <div className="game-header">
        <div>
          <h2 className="game-title game-title-row">
            <span className="game-title-icon"><BoxOfficeIcon size={22} accent="#3b82f6" /></span> Box Office Duel
          </h2>
          <p className="game-desc">
            Which film earned more worldwide? <strong>{max} duels</strong> — win <strong>3+</strong> to take the round.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span className="streak-pill" style={{ cursor: 'default' }} aria-label={`Score ${state.score} correct so far`}>
            {state.score}/{state.results.length} so far
          </span>
          {mode === 'unlimited' && (
            <button
              className="btn btn-ghost btn-sm"
              type="button"
              onClick={() => { if (confirmDiscardRound(state.status === 'playing' && state.results.length > 0, 'Box Office Duel')) onNewRound?.(); }}
            >
              <ResetIcon size={14} /> New Duel
            </button>
          )}
        </div>
      </div>

      <div className="guess-dots" role="img" aria-label={`Duel ${Math.min(state.index + 1, max)} of ${max}, ${state.score} correct`}>
        {Array.from({ length: max }).map((_, i) => {
          const r = state.results[i];
          const cls = r ? (r.correct ? 'win' : 'wrong') : '';
          return <div key={i} className={`guess-dot ${cls}`} title={`Duel ${i + 1} of ${max}`} />;
        })}
      </div>

      {errMsg && (
        <div role="alert" style={{ maxWidth: 560, margin: '0 auto 10px', padding: '8px 12px', borderRadius: 8, background: 'var(--red-soft)', border: '1px solid rgba(230,36,41,0.45)', color: '#ff8a8e', fontSize: 12, textAlign: 'center' }}>
          {errMsg}
        </div>
      )}

      {state.status === 'playing' && displayMatchup && (
        <>
          <div className="boxoffice-vs" aria-live="polite">
            {([displayMatchup.a, displayMatchup.b] as const).map((film, i) => {
              const choice = i as 0 | 1;
              const isCorrect = revealed ? revealed.correctChoice === choice : false;
              const isPicked = revealed ? revealed.picked === choice : false;
              return (
                <React.Fragment key={film.id}>
                  {i === 1 && <div className="boxoffice-vs-badge" aria-hidden="true">VS</div>}
                  <button
                    type="button"
                    className={`boxoffice-card ${revealed ? (isCorrect ? 'correct' : isPicked ? 'wrong' : '') : ''}`}
                    disabled={busy || Boolean(revealed)}
                    aria-label={`${film.title} (${film.year})${revealed ? ` earned ${fmtGross(revealed.grosses[choice])}${isCorrect ? ', the higher gross' : ''}` : ''}`}
                    onClick={() => pick(choice)}
                  >
                    <span className="boxoffice-film">{film.title}</span>
                    <span className="boxoffice-year">{film.year}</span>
                    {revealed && (
                      <span className="boxoffice-gross">
                        {isCorrect ? '✓ ' : isPicked ? '✕ ' : ''}{fmtGross(revealed.grosses[choice])}
                      </span>
                    )}
                  </button>
                </React.Fragment>
              );
            })}
          </div>
          <div style={{ textAlign: 'center', fontSize: 12, color: 'var(--text-muted)', marginTop: 10 }}>
            {revealed
              ? revealed.correct ? '✓ Called it!' : '✕ The other film took it.'
              : `Duel ${state.index + 1} of ${max} — tap the bigger earner.`}
          </div>
        </>
      )}

      {state.results.length > 0 && state.status !== 'playing' && (
        <div className="guess-history">
          {state.results.map((r) => {
            const m = initialData.matchups[r.index];
            if (!m) return null;
            const winner = r.correctChoice === 0 ? m.a : m.b;
            return (
              <div key={r.index} className={`guess-pill ${r.correct ? 'win' : ''}`}>
                <span>{r.correct ? '✓' : '✕'} {winner.title} — {fmtGross(r.grosses[r.correctChoice])}</span>
                <span>{fmtGross(r.grosses[0])} vs {fmtGross(r.grosses[1])}</span>
              </div>
            );
          })}
        </div>
      )}

      {state.status !== 'playing' && (
        <div className={`result-banner ${state.status === 'won' ? 'win' : 'loss'}`}>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 28, fontWeight: 800, textTransform: 'uppercase' }}>
            {state.score}/{max} duels {state.status === 'won' ? '— Box office champ!' : '— Studio execs are disappointed'}
          </div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap', marginTop: 12 }}>
            {mode === 'daily' && (
              <>
                <button className="btn btn-ghost btn-sm" type="button" onClick={copyShare}>
                  {copied ? <CheckBadgeIcon size={14} style={{ color: '#4ade80' }} /> : <CopyIcon size={14} />}
                  {copied ? 'Copied Grid!' : 'Share Grid'}
                </button>
                <NextGameButton nextGame={nextGame} onClick={onNextGame} allDone={allDone} onBragFull={onBragFull} />
              </>
            )}
            {mode === 'unlimited' && (
              <button className="btn btn-gold btn-sm" type="button" onClick={onNewRound}>
                <ResetIcon size={14} /> Next Duel
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
