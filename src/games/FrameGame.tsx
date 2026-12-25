import React, { useState, useEffect } from 'react';
import { FrameIcon, LockIcon, UnlockIcon, ResetIcon, SparklesIcon, CopyIcon, CheckBadgeIcon, type GameMeta } from '../components/Icons';
import { NextGameButton } from '../components/GameFlow';
import { AutocompleteInput, type AcOption } from '../components/AutocompleteInput';
import { api } from '../lib/api';
import type { CatalogMovie, MovieFeedback } from '../lib/types';
import { loadDailyState, saveDailyState, buildGameShareText } from '../lib/storage';

interface GuessItem { id: string; title: string; correct: boolean; feedback?: MovieFeedback; }

interface FrameState {
  guesses: GuessItem[];
  status: 'playing' | 'won' | 'lost';
  frame1Hint?: string;
  frame2Url?: string;
  frame2Hint?: string;
  answer?: { id: string; title: string; year: number; mediaType: string; phase: string };
}

interface Props {
  mode: 'daily' | 'unlimited';
  dateStr: string;
  dayNumber?: number;
  movies: CatalogMovie[];
  initialData: { frame1Url: string; maxGuesses: number; bonusAfterWrong: number; puzzleId?: string };
  restoredState?: FrameState | null;
  onComplete?: (res: { status: 'won' | 'lost'; guesses: number; max: number }, state: FrameState) => void;
  onNewRound?: () => void;
  onNextGame?: () => void;
  nextGame?: GameMeta | null;
  allDone?: boolean;
  onBragFull?: () => void;
}

export function FrameGame({ mode, dateStr, dayNumber = 1, movies, initialData, restoredState, onComplete, onNewRound, onNextGame, nextGame, allDone, onBragFull }: Props) {
  const maxGuesses = initialData.maxGuesses || 7;
  const bonusAfter = initialData.bonusAfterWrong || 5;

  const getInitial = (): FrameState => {
    if (mode === 'daily') {
      return loadDailyState<FrameState>(dateStr, 'frame') || (restoredState && Array.isArray(restoredState.guesses) ? restoredState : { guesses: [], status: 'playing' });
    }
    return { guesses: [], status: 'playing' };
  };

  const [state, setState] = useState<FrameState>(getInitial);
  const [activeFrame, setActiveFrame] = useState<1 | 2>(1);
  const [busy, setBusy] = useState(false);
  const [imgErr, setImgErr] = useState(false);
  const [errMsg, setErrMsg] = useState('');
  const [unlockedToast, setUnlockedToast] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setState(getInitial());
    setActiveFrame(1);
    setImgErr(false);
    setErrMsg('');
    setUnlockedToast(false);
    setCopied(false);
  }, [mode, dateStr, initialData.frame1Url, restoredState?.status]);

  const wrongCount = state.guesses.filter((g) => !g.correct).length;
  const hasFrame2 = Boolean(state.frame2Url);
  const wrongLeftForFrame2 = Math.max(0, bonusAfter - wrongCount);
  const usedIds = new Set(state.guesses.map((g) => g.id));

  const options: AcOption[] = movies
    .filter((m) => !usedIds.has(m.id))
    .map((m) => ({
      id: m.id,
      label: m.title,
      meta: `${m.year} • ${m.media_type === 'show' ? 'Series' : 'Film'}`,
    }));

  const handleGuess = async (opt: AcOption) => {
    if (busy || state.status !== 'playing') return;
    setBusy(true);
    setErrMsg('');
    try {
      const endpoint = mode === 'daily' ? '/api/daily/guess' : '/api/unlimited/guess';
      const payload = mode === 'daily'
        ? { game: 'frame', date: dateStr, movieId: opt.id, wrongCount }
        : { game: 'frame', puzzleId: initialData.puzzleId, movieId: opt.id, wrongCount };
      const res = await api<any>(endpoint, { method: 'POST', body: JSON.stringify(payload) });

      const nextGuesses: GuessItem[] = [
        ...state.guesses,
        { id: opt.id, title: opt.label, correct: res.correct, feedback: res.feedback },
      ];
      const nextStatus: FrameState['status'] = res.correct ? 'won' : res.finished ? 'lost' : 'playing';
      const newlyUnlocked = !state.frame2Url && Boolean(res.frame2Url);

      const next: FrameState = {
        guesses: nextGuesses,
        status: nextStatus,
        frame1Hint: res.frame1Hint || state.frame1Hint,
        frame2Url: res.frame2Url || state.frame2Url,
        frame2Hint: res.frame2Hint || state.frame2Hint,
        answer: res.answer || state.answer,
      };
      setState(next);
      if (mode === 'daily') saveDailyState(dateStr, 'frame', next);
      if (newlyUnlocked && nextStatus === 'playing') {
        setActiveFrame(2);
        setImgErr(false);
        setUnlockedToast(true);
      }
      if (nextStatus !== 'playing' && onComplete) {
        onComplete({ status: nextStatus, guesses: nextGuesses.length, max: maxGuesses }, next);
      }
    } catch (e: any) {
      setErrMsg(e.message || 'Could not check your guess. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const copyShare = async () => {
    const text = buildGameShareText('frame', dayNumber, dateStr, { status: state.status, guesses: state.guesses.length, max: maxGuesses });
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  const currentUrl = activeFrame === 2 && state.frame2Url ? state.frame2Url : initialData.frame1Url;

  return (
    <div className="card game-card" style={{ '--game-accent': '#e62429', '--game-accent-soft': 'rgba(230, 36, 41, 0.16)' } as React.CSSProperties}>
      <div className="game-header">
        <div>
          <h2 className="game-title game-title-row">
            <span className="game-title-icon"><FrameIcon size={22} accent="#e62429" /></span> Frame Guess
            <span className="tier-badge tier-hard" style={{ fontSize: 10 }}>Main Game</span>
          </h2>
          <p className="game-desc">
            Name the Marvel movie or Disney+ show from an obscure scene frame. <strong>3 wrong guesses</strong> unlocks a hint; <strong>5 wrong guesses</strong> unlocks Frame 2!
          </p>
        </div>
        {mode === 'unlimited' && (
          <button className="btn btn-ghost btn-sm" type="button" onClick={onNewRound}>
            <ResetIcon size={14} /> New Frame
          </button>
        )}
      </div>

      <div className="frame-switcher">
        <button
          type="button"
          className={`frame-tab ${activeFrame === 1 ? 'active' : ''}`}
          onClick={() => { setActiveFrame(1); setImgErr(false); }}
        >
          Frame 1
        </button>
        <button
          type="button"
          className={`frame-tab ${activeFrame === 2 ? 'active' : ''} ${!hasFrame2 ? 'locked' : ''}`}
          disabled={!hasFrame2}
          onClick={() => { setActiveFrame(2); setImgErr(false); }}
        >
          {hasFrame2
            ? <><UnlockIcon size={13} style={{ verticalAlign: -2, marginRight: 4 }} />Frame 2</>
            : <><LockIcon size={13} style={{ verticalAlign: -2, marginRight: 4 }} />Frame 2 ({wrongLeftForFrame2} wrong guess{wrongLeftForFrame2 === 1 ? '' : 'es'} until unlock)</>}
        </button>
      </div>

      {unlockedToast && state.status === 'playing' && (
        <div style={{ maxWidth: 640, margin: '0 auto 10px', padding: '8px 12px', borderRadius: 10, background: 'var(--gold-soft)', border: '1px solid rgba(245,183,49,0.45)', color: 'var(--gold)', fontSize: 12, fontWeight: 700, textAlign: 'center' }}>
          <SparklesIcon size={14} style={{ verticalAlign: -2, marginRight: 5 }} /> Bonus Frame 2 unlocked from the same title!
        </div>
      )}

      <div className="media-frame landscape">
        {!imgErr ? (
          <img
            src={currentUrl}
            alt="Obscure Marvel movie or show frame"
            onError={() => setImgErr(true)}
          />
        ) : (
          <div style={{ height: '100%', display: 'grid', placeItems: 'center', padding: 20, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
            Image couldn&apos;t load right now.{state.frame1Hint ? ` Clue: ${activeFrame === 2 && state.frame2Hint ? state.frame2Hint : state.frame1Hint}` : ' Try a guess or switch frames.'}
          </div>
        )}
      </div>

      <div className="guess-dots" aria-label="Guess tracker">
        {Array.from({ length: maxGuesses }).map((_, i) => {
          const g = state.guesses[i];
          const cls = g ? (g.correct ? 'win' : 'wrong') : i >= bonusAfter ? 'bonus' : '';
          return (
            <div
              key={i}
              className={`guess-dot ${cls}`}
              title={i === bonusAfter ? 'Frame 2 is unlocked for this guess (after 5 wrong guesses)' : `Guess ${i + 1}`}
            />
          );
        })}
      </div>

      {wrongCount >= 3 && state.status === 'playing' && (activeFrame === 2 ? state.frame2Hint : state.frame1Hint) && (
        <div style={{ maxWidth: 560, margin: '0 auto 10px', textAlign: 'center', fontSize: 12, color: 'var(--text-muted)' }}>
          Hint: <span style={{ color: 'var(--gold)', fontWeight: 600 }}>{activeFrame === 2 && state.frame2Hint ? state.frame2Hint : state.frame1Hint}</span>
        </div>
      )}

      {errMsg && (
        <div role="alert" style={{ maxWidth: 560, margin: '0 auto 10px', padding: '8px 12px', borderRadius: 8, background: 'var(--red-soft)', border: '1px solid rgba(230,36,41,0.45)', color: '#ff8a8e', fontSize: 12, textAlign: 'center' }}>
          {errMsg}
        </div>
      )}

      {state.status === 'playing' && (
        <AutocompleteInput
          options={options}
          placeholder="Type a movie or show (try 'capta' for Captain...)"
          disabled={busy}
          onSelect={handleGuess}
          buttonLabel={busy ? '...' : `Guess (${state.guesses.length + 1}/${maxGuesses})`}
        />
      )}

      {state.guesses.length > 0 && (
        <div className="guess-history">
          {state.guesses.map((g, i) => (
            <div key={i} className={`guess-pill ${g.correct ? 'win' : ''}`} style={{ flexDirection: 'column', alignItems: 'stretch', gap: 5 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>{i + 1}. {g.title}</span>
                <span>{g.correct ? '✓ MATCH' : '✕'}</span>
              </div>
              {!g.correct && g.feedback && (
                <div className="clue-chips">
                  <span className={`clue-chip ${g.feedback.yearDir === 'exact' ? 'exact' : ''}`}>
                    Year: {g.feedback.year} {g.feedback.yearDir === 'exact' ? '✓' : g.feedback.yearDir === 'higher' ? '↑ Newer' : '↓ Older'}
                  </span>
                  <span className={`clue-chip ${g.feedback.phaseMatch ? 'exact' : ''}`}>
                    {g.feedback.phase} {g.feedback.phaseMatch ? '✓' : '✕'}
                  </span>
                  <span className={`clue-chip ${g.feedback.mediaMatch ? 'exact' : ''}`}>
                    {g.feedback.mediaType === 'show' ? 'Series' : 'Film'} {g.feedback.mediaMatch ? '✓' : '✕'}
                  </span>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {state.status !== 'playing' && state.answer && (
        <div className={`result-banner ${state.status === 'won' ? 'win' : 'loss'}`}>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 800, textTransform: 'uppercase' }}>
            {state.status === 'won' ? `Nailed it in ${state.guesses.length}/${maxGuesses}!` : 'Out of guesses'}
          </div>
          <div style={{ fontSize: 15, fontWeight: 700, marginTop: 4 }}>
            {state.answer.title} <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>({state.answer.year} • {state.answer.phase})</span>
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
                <ResetIcon size={14} /> Next Random Frame
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
