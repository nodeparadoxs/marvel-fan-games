import React, { useState, useEffect } from 'react';
import { Eye, ZoomIn, RefreshCw } from 'lucide-react';
import { AutocompleteInput, type AcOption } from '../components/AutocompleteInput';
import { api } from '../lib/api';
import type { CatalogCharacter } from '../lib/types';
import { loadDailyState, saveDailyState } from '../lib/storage';

interface GuessItem { id: string; name: string; correct: boolean; }

interface HeroState {
  guesses: GuessItem[];
  status: 'playing' | 'won' | 'lost';
  clue?: string;
  answer?: { id: string; name: string; actor: string; team: string; hint: string };
}

interface Props {
  variant: 'blur' | 'zoom';
  mode: 'daily' | 'unlimited';
  dateStr: string;
  characters: CatalogCharacter[];
  initialData: { imageUrl: string; focalX?: number; focalY?: number; maxGuesses: number; puzzleId?: string };
  onComplete?: (res: { status: 'won' | 'lost'; guesses: number; max: number }) => void;
  onNewRound?: () => void;
}

const BLUR_STEPS = [26, 18, 12, 7, 3.5, 1.2, 0];
const ZOOM_STEPS = [5.0, 3.4, 2.4, 1.7, 1.25, 1.05, 1.0];

export function HeroRevealGame({ variant, mode, dateStr, characters, initialData, onComplete, onNewRound }: Props) {
  const maxGuesses = initialData.maxGuesses || 6;
  const [state, setState] = useState<HeroState>(() => {
    if (mode === 'daily') {
      return loadDailyState<HeroState>(dateStr, variant) || { guesses: [], status: 'playing' };
    }
    return { guesses: [], status: 'playing' };
  });
  const [busy, setBusy] = useState(false);
  const [imgErr, setImgErr] = useState(false);

  useEffect(() => {
    if (mode === 'daily') {
      setState(loadDailyState<HeroState>(dateStr, variant) || { guesses: [], status: 'playing' });
    } else {
      setState({ guesses: [], status: 'playing' });
    }
    setImgErr(false);
  }, [variant, mode, dateStr, initialData.imageUrl]);

  const wrongCount = state.guesses.filter((g) => !g.correct).length;
  const usedIds = new Set(state.guesses.map((g) => g.id));
  const options: AcOption[] = characters
    .filter((c) => !usedIds.has(c.id))
    .map((c) => ({ id: c.id, label: c.name, meta: c.actor }));

  const stepIdx = state.status !== 'playing' ? 6 : Math.min(wrongCount, 5);
  const imgStyle: React.CSSProperties =
    variant === 'blur'
      ? {
          filter: `blur(${BLUR_STEPS[stepIdx]}px)`,
          transform: stepIdx < 6 ? 'scale(1.12)' : 'scale(1)',
        }
      : {
          transformOrigin: `${initialData.focalX ?? 50}% ${initialData.focalY ?? 28}%`,
          transform: `scale(${ZOOM_STEPS[stepIdx]})`,
        };

  const handleGuess = async (opt: AcOption) => {
    if (busy || state.status !== 'playing') return;
    setBusy(true);
    try {
      const endpoint = mode === 'daily' ? '/api/daily/guess' : '/api/unlimited/guess';
      const payload = mode === 'daily'
        ? { game: variant, date: dateStr, charId: opt.id, wrongCount }
        : { game: variant, puzzleId: initialData.puzzleId, charId: opt.id, wrongCount };
      const res = await api<any>(endpoint, { method: 'POST', body: JSON.stringify(payload) });
      const nextGuesses = [...state.guesses, { id: opt.id, name: opt.label, correct: res.correct }];
      const nextStatus: HeroState['status'] = res.correct ? 'won' : res.finished ? 'lost' : 'playing';
      const next: HeroState = {
        guesses: nextGuesses,
        status: nextStatus,
        clue: res.clue || state.clue,
        answer: res.answer || state.answer,
      };
      setState(next);
      if (mode === 'daily') saveDailyState(dateStr, variant, next);
      if (nextStatus !== 'playing' && onComplete) {
        onComplete({ status: nextStatus, guesses: nextGuesses.length, max: maxGuesses });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card game-card">
      <div className="game-header">
        <div>
          <h2 className="game-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {variant === 'blur' ? <Eye size={22} color="#f5b731" /> : <ZoomIn size={22} color="#3b82f6" />}
            {variant === 'blur' ? 'Blurry Hero' : 'Zoomed Hero'}
          </h2>
          <p className="game-desc">
            {variant === 'blur'
              ? 'Each wrong guess sharpens the image. Who is the Marvel character or main cast member?'
              : 'Tightly zoomed in — each wrong guess zooms out further until the full reveal.'}
          </p>
        </div>
        {mode === 'unlimited' && (
          <button className="btn btn-ghost btn-sm" onClick={onNewRound}>
            <RefreshCw size={14} /> New Hero
          </button>
        )}
      </div>

      <div className="media-frame portrait">
        {!imgErr ? (
          <img
            src={initialData.imageUrl}
            alt="Mystery Marvel character"
            referrerPolicy="no-referrer"
            style={imgStyle}
            onError={() => setImgErr(true)}
          />
        ) : (
          <div style={{ height: '100%', display: 'grid', placeItems: 'center', padding: 16, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
            Image host unavailable. {state.clue ? `Clue: ${state.clue}` : ''}
          </div>
        )}
      </div>

      <div style={{ textAlign: 'center', fontSize: 12, color: 'var(--text-muted)', marginBottom: 8 }}>
        {variant === 'blur'
          ? (state.status === 'playing' ? `Blur level: ${BLUR_STEPS[stepIdx]}px` : 'Full clarity revealed!')
          : (state.status === 'playing' ? `Zoom level: ${ZOOM_STEPS[stepIdx].toFixed(1)}×` : 'Full view revealed!')}
      </div>

      <div className="guess-dots">
        {Array.from({ length: maxGuesses }).map((_, i) => {
          const g = state.guesses[i];
          return <div key={i} className={`guess-dot ${g ? (g.correct ? 'win' : 'wrong') : ''}`} />;
        })}
      </div>

      {state.clue && state.status === 'playing' && (
        <div style={{ maxWidth: 500, margin: '0 auto 10px', textAlign: 'center', fontSize: 12, color: 'var(--gold)' }}>
          Clue: <strong>{state.clue}</strong>
        </div>
      )}

      {state.status === 'playing' && (
        <AutocompleteInput
          options={options}
          placeholder="Search hero or actor (e.g. 'iron', 'spider', 'loki')..."
          disabled={busy}
          onSelect={handleGuess}
          buttonLabel={busy ? '...' : `Guess (${state.guesses.length + 1}/${maxGuesses})`}
        />
      )}

      {state.guesses.length > 0 && (
        <div className="guess-history">
          {state.guesses.map((g, i) => (
            <div key={i} className={`guess-pill ${g.correct ? 'win' : ''}`}>
              <span>{i + 1}. {g.name}</span>
              <span>{g.correct ? '✓ MATCH' : '✕'}</span>
            </div>
          ))}
        </div>
      )}

      {state.status !== 'playing' && state.answer && (
        <div className={`result-banner ${state.status === 'won' ? 'win' : 'loss'}`}>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 800, textTransform: 'uppercase' }}>
            {state.status === 'won' ? `Got it in ${state.guesses.length}/${maxGuesses}!` : 'Missed!'}
          </div>
          <div style={{ fontSize: 16, fontWeight: 700, marginTop: 4 }}>{state.answer.name}</div>
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Played by {state.answer.actor} • {state.answer.team}</div>
          {mode === 'unlimited' && (
            <button className="btn btn-gold btn-sm" style={{ marginTop: 12 }} onClick={onNewRound}>
              <RefreshCw size={14} /> Next Random Hero
            </button>
          )}
        </div>
      )}
    </div>
  );
}
