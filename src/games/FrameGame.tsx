import React, { useState, useEffect } from 'react';
import { Film, Lock, Unlock, RefreshCw, Sparkles } from 'lucide-react';
import { AutocompleteInput, type AcOption } from '../components/AutocompleteInput';
import { api } from '../lib/api';
import type { CatalogMovie } from '../lib/types';
import { loadDailyState, saveDailyState } from '../lib/storage';

interface GuessItem { id: string; title: string; correct: boolean; }

interface FrameState {
  guesses: GuessItem[];
  status: 'playing' | 'won' | 'lost';
  frame2Url?: string;
  frame2Hint?: string;
  answer?: { id: string; title: string; year: number; mediaType: string; phase: string };
}

interface Props {
  mode: 'daily' | 'unlimited';
  dateStr: string;
  movies: CatalogMovie[];
  initialData: { frame1Url: string; frame1Hint: string; maxGuesses: number; bonusAfterWrong: number; puzzleId?: string };
  onComplete?: (res: { status: 'won' | 'lost'; guesses: number; max: number }) => void;
  onNewRound?: () => void;
}

export function FrameGame({ mode, dateStr, movies, initialData, onComplete, onNewRound }: Props) {
  const maxGuesses = initialData.maxGuesses || 7;
  const bonusAfter = initialData.bonusAfterWrong || 5;

  const [state, setState] = useState<FrameState>(() => {
    if (mode === 'daily') {
      return loadDailyState<FrameState>(dateStr, 'frame') || { guesses: [], status: 'playing' };
    }
    return { guesses: [], status: 'playing' };
  });
  const [activeFrame, setActiveFrame] = useState<1 | 2>(1);
  const [busy, setBusy] = useState(false);
  const [imgErr, setImgErr] = useState(false);
  const [unlockedToast, setUnlockedToast] = useState(false);

  useEffect(() => {
    if (mode === 'daily') {
      setState(loadDailyState<FrameState>(dateStr, 'frame') || { guesses: [], status: 'playing' });
    } else {
      setState({ guesses: [], status: 'playing' });
    }
    setActiveFrame(1);
    setImgErr(false);
    setUnlockedToast(false);
  }, [mode, dateStr, initialData.frame1Url]);

  const wrongCount = state.guesses.filter((g) => !g.correct).length;
  const hasFrame2 = Boolean(state.frame2Url);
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
    try {
      const endpoint = mode === 'daily' ? '/api/daily/guess' : '/api/unlimited/guess';
      const payload = mode === 'daily'
        ? { game: 'frame', date: dateStr, movieId: opt.id, wrongCount }
        : { game: 'frame', puzzleId: initialData.puzzleId, movieId: opt.id, wrongCount };
      const res = await api<any>(endpoint, { method: 'POST', body: JSON.stringify(payload) });

      const nextGuesses = [...state.guesses, { id: opt.id, title: opt.label, correct: res.correct }];
      const nextStatus: FrameState['status'] = res.correct ? 'won' : res.finished ? 'lost' : 'playing';
      const newlyUnlocked = !state.frame2Url && Boolean(res.frame2Url);

      const next: FrameState = {
        guesses: nextGuesses,
        status: nextStatus,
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
        onComplete({ status: nextStatus, guesses: nextGuesses.length, max: maxGuesses });
      }
    } finally {
      setBusy(false);
    }
  };

  const currentUrl = activeFrame === 2 && state.frame2Url ? state.frame2Url : initialData.frame1Url;

  return (
    <div className="card game-card">
      <div className="game-header">
        <div>
          <h2 className="game-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Film size={22} color="#e62429" /> Frame Guess
            <span className="tier-badge tier-hard" style={{ fontSize: 10 }}>Main Game</span>
          </h2>
          <p className="game-desc">
            Name the Marvel movie or Disney+ show from an obscure scene frame. After <strong>5 wrong tries</strong>, a 2nd frame unlocks!
          </p>
        </div>
        {mode === 'unlimited' && (
          <button className="btn btn-ghost btn-sm" onClick={onNewRound}>
            <RefreshCw size={14} /> New Frame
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
          {hasFrame2 ? <><Unlock size={12} style={{ verticalAlign: -1, marginRight: 4 }} />Frame 2</> : <><Lock size={12} style={{ verticalAlign: -1, marginRight: 4 }} />Frame 2 ({Math.max(0, bonusAfter - wrongCount)} wrong left)</>}
        </button>
      </div>

      {unlockedToast && state.status === 'playing' && (
        <div style={{ maxWidth: 640, margin: '0 auto 10px', padding: '8px 12px', borderRadius: 10, background: 'var(--gold-soft)', border: '1px solid rgba(245,183,49,0.45)', color: 'var(--gold)', fontSize: 12, fontWeight: 700, textAlign: 'center' }}>
          <Sparkles size={13} style={{ verticalAlign: -2, marginRight: 5 }} /> Bonus Frame 2 unlocked from the same title!
        </div>
      )}

      <div className="media-frame landscape">
        {!imgErr ? (
          <img
            src={currentUrl}
            alt="Obscure Marvel movie or show frame"
            referrerPolicy="no-referrer"
            onError={() => setImgErr(true)}
          />
        ) : (
          <div style={{ height: '100%', display: 'grid', placeItems: 'center', padding: 20, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
            Image couldn&apos;t load from source host. Clue: {activeFrame === 2 ? state.frame2Hint : initialData.frame1Hint}
          </div>
        )}
      </div>

      <div className="guess-dots" aria-label="Guess tracker">
        {Array.from({ length: maxGuesses }).map((_, i) => {
          const g = state.guesses[i];
          const cls = g ? (g.correct ? 'win' : 'wrong') : i >= bonusAfter ? 'bonus' : '';
          return <div key={i} className={`guess-dot ${cls}`} title={i === bonusAfter ? 'Frame 2 unlocks before this guess!' : undefined} />;
        })}
      </div>

      {wrongCount >= 3 && state.status === 'playing' && (
        <div style={{ maxWidth: 560, margin: '0 auto 10px', textAlign: 'center', fontSize: 12, color: 'var(--text-muted)' }}>
          Hint: <span style={{ color: 'var(--gold)', fontWeight: 600 }}>{activeFrame === 2 && state.frame2Hint ? state.frame2Hint : initialData.frame1Hint}</span>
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
            <div key={i} className={`guess-pill ${g.correct ? 'win' : ''}`}>
              <span>{i + 1}. {g.title}</span>
              <span>{g.correct ? '✓ MATCH' : '✕'}</span>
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
          {mode === 'unlimited' && (
            <button className="btn btn-gold btn-sm" style={{ marginTop: 12 }} onClick={onNewRound}>
              <RefreshCw size={14} /> Next Random Frame
            </button>
          )}
        </div>
      )}
    </div>
  );
}
