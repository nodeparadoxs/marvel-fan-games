import React, { useState, useEffect } from 'react';
import { BlurIcon, ZoomIcon, ResetIcon, CopyIcon, CheckBadgeIcon, type GameMeta } from '../components/Icons';
import { NextGameButton } from '../components/GameFlow';
import { AutocompleteInput, type AcOption } from '../components/AutocompleteInput';
import { api } from '../lib/api';
import type { CatalogCharacter, CharFeedback } from '../lib/types';
import { loadDailyState, saveDailyState, buildGameShareText } from '../lib/storage';

interface GuessItem { id: string; name: string; correct: boolean; feedback?: CharFeedback; }

interface HeroState {
  guesses: GuessItem[];
  status: 'playing' | 'won' | 'lost';
  clue?: string;
  gaveUp?: boolean;
  answer?: { id: string; name: string; actor: string; team: string; hint: string };
}

interface Props {
  variant: 'blur' | 'zoom';
  mode: 'daily' | 'unlimited';
  dateStr: string;
  dayNumber?: number;
  characters: CatalogCharacter[];
  initialData: { imageUrl: string; focalX?: number; focalY?: number; maxGuesses: number; puzzleId?: string };
  restoredState?: HeroState | null;
  onComplete?: (res: { status: 'won' | 'lost'; guesses: number; max: number }, state: HeroState) => void;
  onNewRound?: () => void;
  onNextGame?: () => void;
  nextGame?: GameMeta | null;
  allDone?: boolean;
  onBragFull?: () => void;
}

const BLUR_STEPS = [26, 18, 12, 7, 3.5, 1.2, 0];
const ZOOM_STEPS = [5.0, 3.4, 2.4, 1.7, 1.25, 1.05, 1.0];

export function HeroRevealGame({ variant, mode, dateStr, dayNumber = 1, characters, initialData, restoredState, onComplete, onNewRound, onNextGame, nextGame, allDone, onBragFull }: Props) {
  const unlimited = variant === 'blur';
  const maxGuesses = initialData.maxGuesses || 6;

  const reopenOldBlurLoss = (st: HeroState): HeroState => {
    // Blurry Hero used to end after 6 wrong guesses. Reopen those old losses so the player can keep guessing.
    if (unlimited && st.status === 'lost' && !st.gaveUp) {
      return { ...st, status: 'playing', answer: undefined };
    }
    return st;
  };

  const getInitial = (): HeroState => {
    if (mode === 'daily') {
      const saved = loadDailyState<HeroState>(dateStr, variant) || (restoredState && Array.isArray(restoredState.guesses) ? restoredState : { guesses: [], status: 'playing' });
      return reopenOldBlurLoss(saved);
    }
    return { guesses: [], status: 'playing' };
  };

  const [state, setState] = useState<HeroState>(getInitial);
  const [busy, setBusy] = useState(false);
  const [imgErr, setImgErr] = useState(false);
  const [errMsg, setErrMsg] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setState(getInitial());
    setImgErr(false);
    setErrMsg('');
    setCopied(false);
  }, [variant, mode, dateStr, initialData.imageUrl, restoredState?.status]);

  const wrongCount = state.guesses.filter((g) => !g.correct).length;
  const usedIds = new Set(state.guesses.map((g) => g.id));
  const options: AcOption[] = characters
    .filter((c) => !usedIds.has(c.id))
    .map((c) => ({ id: c.id, label: c.name, meta: c.actor }));

  const stepIdx = state.status !== 'playing'
    ? 6
    : unlimited
      ? Math.min(wrongCount, 6)
      : Math.min(wrongCount, 5);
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
    setErrMsg('');
    try {
      const endpoint = mode === 'daily' ? '/api/daily/guess' : '/api/unlimited/guess';
      const payload = mode === 'daily'
        ? { game: variant, date: dateStr, charId: opt.id, wrongCount }
        : { game: variant, puzzleId: initialData.puzzleId, charId: opt.id, wrongCount };
      const res = await api<any>(endpoint, { method: 'POST', body: JSON.stringify(payload) });
      const nextGuesses: GuessItem[] = [...state.guesses, { id: opt.id, name: opt.label, correct: res.correct, feedback: res.feedback }];
      const nextStatus: HeroState['status'] = res.correct ? 'won' : (!unlimited && res.finished) ? 'lost' : 'playing';
      const next: HeroState = {
        guesses: nextGuesses,
        status: nextStatus,
        clue: res.clue || state.clue,
        answer: res.answer || state.answer,
      };
      setState(next);
      if (mode === 'daily') saveDailyState(dateStr, variant, next);
      if (nextStatus !== 'playing' && onComplete) {
        onComplete({ status: nextStatus, guesses: nextGuesses.length, max: maxGuesses }, next);
      }
    } catch (e: any) {
      setErrMsg(e.message || 'Could not check your guess. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleGiveUp = async () => {
    if (!unlimited || busy || state.status !== 'playing' || wrongCount < 6) return;
    if (!window.confirm('Give up and reveal the hero?')) return;
    setBusy(true);
    setErrMsg('');
    try {
      const endpoint = mode === 'daily' ? '/api/daily/guess' : '/api/unlimited/guess';
      const payload = mode === 'daily'
        ? { game: variant, date: dateStr, charId: '', wrongCount, giveUp: true }
        : { game: variant, puzzleId: initialData.puzzleId, charId: '', wrongCount, giveUp: true };
      const res = await api<any>(endpoint, { method: 'POST', body: JSON.stringify(payload) });
      if (!res.answer) throw new Error('Could not reveal the hero. Keep guessing!');
      const next: HeroState = {
        guesses: state.guesses,
        status: 'lost',
        gaveUp: true,
        clue: res.clue || state.clue,
        answer: res.answer,
      };
      setState(next);
      if (mode === 'daily') saveDailyState(dateStr, variant, next);
      if (onComplete) onComplete({ status: 'lost', guesses: state.guesses.length, max: state.guesses.length }, next);
    } catch (e: any) {
      setErrMsg(e.message || 'Could not give up right now. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const copyShare = async () => {
    const text = buildGameShareText(variant, dayNumber, dateStr, { status: state.status, guesses: state.guesses.length, max: maxGuesses });
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  return (
    <div className="card game-card" style={{ '--game-accent': variant === 'blur' ? '#f5b731' : '#3b82f6', '--game-accent-soft': variant === 'blur' ? 'rgba(245, 183, 49, 0.16)' : 'rgba(59, 130, 246, 0.16)' } as React.CSSProperties}>
      <div className="game-header">
        <div>
          <h2 className="game-title game-title-row">
            <span className="game-title-icon">{variant === 'blur' ? <BlurIcon size={22} accent="#f5b731" /> : <ZoomIcon size={22} accent="#3b82f6" />}</span>
            {variant === 'blur' ? 'Blurry Hero' : 'Zoomed Hero'}
          </h2>
          <p className="game-desc">
            {variant === 'blur'
              ? 'Unlimited guesses. Each wrong guess reduces the blur and shows team affiliation closeness.'
              : 'Each wrong guess zooms out farther and shows team affiliation closeness.'}
          </p>
        </div>
        {mode === 'unlimited' && (
          <button className="btn btn-ghost btn-sm" type="button" onClick={onNewRound}>
            <ResetIcon size={14} /> New Hero
          </button>
        )}
      </div>

      <div className="media-frame hero">
        {!imgErr ? (
          <img
            src={initialData.imageUrl}
            alt={variant === 'blur' ? 'Blurred Marvel character portrait' : 'Zoomed-in Marvel character portrait'}
            style={imgStyle}
            onError={() => setImgErr(true)}
          />
        ) : (
          <div style={{ height: '100%', display: 'grid', placeItems: 'center', padding: 20, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
            Portrait couldn&apos;t load right now.{state.clue ? ` Clue: ${state.clue}` : ''}
          </div>
        )}
      </div>

      {unlimited ? (
        <div className="guess-dots" aria-label="Guess tracker" style={{ justifyContent: 'center', fontSize: 13, color: 'var(--text-muted)', fontWeight: 700 }}>
          {state.status === 'playing'
            ? `Guess #${state.guesses.length + 1} • Unlimited guesses`
            : state.status === 'won'
              ? `Solved in ${state.guesses.length} ${state.guesses.length === 1 ? 'try' : 'tries'}`
              : `Gave up after ${state.guesses.length} ${state.guesses.length === 1 ? 'try' : 'tries'}`}
        </div>
      ) : (
        <div className="guess-dots" aria-label="Guess tracker">
          {Array.from({ length: maxGuesses }).map((_, i) => {
            const g = state.guesses[i];
            const cls = g ? (g.correct ? 'win' : 'wrong') : '';
            return <div key={i} className={`guess-dot ${cls}`} />;
          })}
        </div>
      )}

      {state.clue && state.status === 'playing' && (
        <div style={{ maxWidth: 520, margin: '0 auto 10px', textAlign: 'center', fontSize: 12, color: 'var(--text-muted)' }}>
          Clue: <span style={{ color: 'var(--gold)', fontWeight: 700 }}>{state.clue}</span>
        </div>
      )}

      {errMsg && (
        <div role="alert" style={{ maxWidth: 520, margin: '0 auto 10px', padding: '8px 12px', borderRadius: 8, background: 'var(--red-soft)', border: '1px solid rgba(230,36,41,0.45)', color: '#ff8a8e', fontSize: 12, textAlign: 'center' }}>
          {errMsg}
        </div>
      )}

      {state.status === 'playing' && (
        <AutocompleteInput
          options={options}
          placeholder="Search character or actor..."
          disabled={busy}
          onSelect={handleGuess}
          buttonLabel={busy ? '...' : unlimited ? `Guess #${state.guesses.length + 1}` : `Guess (${state.guesses.length + 1}/${maxGuesses})`}
        />
      )}

      {unlimited && state.status === 'playing' && wrongCount >= 6 && (
        <div style={{ textAlign: 'center', marginTop: 10 }}>
          <button
            type="button"
            onClick={handleGiveUp}
            disabled={busy}
            style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: 12, textDecoration: 'underline', cursor: 'pointer', padding: 4 }}
          >
            Give up and reveal the hero
          </button>
        </div>
      )}

      {state.guesses.length > 0 && (
        <div className="guess-history">
          {state.guesses.map((g, i) => (
            <div key={i} className={`guess-pill ${g.correct ? 'win' : ''}`} style={{ flexDirection: 'column', alignItems: 'stretch', gap: 5 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>{i + 1}. {g.name}</span>
                <span>{g.correct ? '✓ MATCH' : '✕'}</span>
              </div>
              {!g.correct && g.feedback && (
                <div className="clue-chips">
                  <span className={`clue-chip ${g.feedback.teamMatch ? 'exact' : ''}`}>
                    Team: {g.feedback.team} {g.feedback.teamMatch ? '✓ Same Team!' : '✕'}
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
            {state.status === 'won'
              ? (unlimited
                ? `Identified in ${state.guesses.length} ${state.guesses.length === 1 ? 'try' : 'tries'}!`
                : `Identified in ${state.guesses.length}/${maxGuesses}!`)
              : (unlimited ? 'Gave up' : 'Out of guesses')}
          </div>
          <div style={{ fontSize: 15, fontWeight: 700, marginTop: 4 }}>
            {state.answer.name} <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>({state.answer.actor} • {state.answer.team})</span>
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
                <ResetIcon size={14} /> Next Random Hero
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
