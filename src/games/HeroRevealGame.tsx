import React, { useState, useEffect } from 'react';
import { BlurIcon, ResetIcon, CopyIcon, CheckBadgeIcon, type GameMeta } from '../components/Icons';
import { NextGameButton } from '../components/GameFlow';
import { AutocompleteInput, type AcOption } from '../components/AutocompleteInput';
import { api } from '../lib/api';
import type { CatalogCharacter, CharFeedback } from '../lib/types';
import { loadDailyState, saveDailyState, buildGameShareText, confirmDiscardRound, loadUnlimitedState, saveUnlimitedState } from '../lib/storage';

interface GuessItem { id: string; name: string; correct: boolean; feedback?: CharFeedback; }

interface HeroState {
  guesses: GuessItem[];
  status: 'playing' | 'won' | 'lost';
  clue?: string;
  gaveUp?: boolean;
  answer?: { id: string; name: string; actor: string; team: string; hint: string };
  clearImageUrl?: string;
  stateToken?: string;
}

interface Props {
  variant?: 'blur';
  mode: 'daily' | 'unlimited';
  dateStr: string;
  dayNumber?: number;
  characters: CatalogCharacter[];
  initialData: { imageUrl: string; maxGuesses: number; parGuesses?: number; puzzleId?: string; stateToken?: string; teamClue?: string };
  restoredState?: HeroState | null;
  onComplete?: (res: { status: 'won' | 'lost'; guesses: number; max: number }, state: HeroState) => void;
  onNewRound?: () => void;
  onNextGame?: () => void;
  nextGame?: GameMeta | null;
  allDone?: boolean;
  onBragFull?: () => void;
}

// The server already serves a downscaled, pre-blurred portrait (the clear
// original never reaches the browser during play). These CSS steps add the
// progression on top; the first level is guessable from shape/colors/team.
const BLUR_STEPS = [8, 5.5, 3.5, 2, 1, 0.4, 0];
const GIVE_UP_AFTER = 6;

export function HeroRevealGame({ mode, dateStr, dayNumber = 1, characters, initialData, restoredState, onComplete, onNewRound, onNextGame, nextGame, allDone, onBragFull }: Props) {
  const parGuesses = initialData.parGuesses || initialData.maxGuesses || 6;
  const roundKey = initialData.stateToken || initialData.puzzleId || '';

  const getInitial = (): HeroState => {
    if (mode === 'daily') {
      const saved = loadDailyState<HeroState>(dateStr, 'blur') || (restoredState && Array.isArray(restoredState.guesses) ? restoredState : null);
      if (saved && (saved.stateToken || saved.status !== 'playing' || saved.guesses.length === 0)) {
        return { ...saved, stateToken: saved.stateToken || initialData.stateToken };
      }
      return { guesses: [], status: 'playing', stateToken: initialData.stateToken };
    }
    return loadUnlimitedState<HeroState>('blur', roundKey) || { guesses: [], status: 'playing', stateToken: roundKey };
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
  }, [mode, dateStr, initialData.imageUrl, restoredState?.status]);

  useEffect(() => { if (mode === 'unlimited') saveUnlimitedState('blur', roundKey, state); }, [mode, roundKey, state]);

  const wrongCount = state.guesses.filter((g) => !g.correct).length;
  const usedIds = new Set(state.guesses.map((g) => g.id));
  const options: AcOption[] = characters
    .filter((c) => !usedIds.has(c.id))
    .map((c) => ({ id: c.id, label: c.name, meta: c.actor, search: `${c.aliases || ''}, ${c.name}, ${c.actor}, ${c.team}` }));

  const stepIdx = state.status !== 'playing' ? 6 : Math.min(wrongCount, 6);
  const imgStyle: React.CSSProperties = {
    filter: state.status !== 'playing' && state.clearImageUrl ? 'none' : `blur(${BLUR_STEPS[stepIdx]}px)`,
    transform: stepIdx < 6 ? 'scale(1.08)' : 'scale(1)',
  };

  const handleGuess = async (opt: AcOption) => {
    if (busy || state.status !== 'playing') return;
    setBusy(true);
    setErrMsg('');
    try {
      const endpoint = mode === 'daily' ? '/api/daily/guess' : '/api/unlimited/guess';
      const payload = mode === 'daily'
        ? { game: 'blur', date: dateStr, charId: opt.id, stateToken: state.stateToken }
        : { game: 'blur', puzzleId: state.stateToken, stateToken: state.stateToken, charId: opt.id };
      const res = await api<any>(endpoint, { method: 'POST', body: JSON.stringify(payload) });
      const nextGuesses: GuessItem[] = [...state.guesses, { id: opt.id, name: opt.label, correct: res.correct, feedback: res.feedback }];
      const nextStatus: HeroState['status'] = res.correct ? 'won' : res.finished ? 'lost' : 'playing';
      const next: HeroState = {
        guesses: nextGuesses,
        status: nextStatus,
        clue: res.clue || state.clue,
        answer: res.answer || state.answer,
        clearImageUrl: res.clearImageUrl || state.clearImageUrl,
        stateToken: res.stateToken || state.stateToken,
      };
      setState(next);
      if (mode === 'daily') saveDailyState(dateStr, 'blur', next);
      if (nextStatus !== 'playing' && onComplete) {
        onComplete({ status: nextStatus, guesses: nextGuesses.length, max: parGuesses }, next);
      }
    } catch (e: any) {
      setErrMsg(e.message || 'Could not check your guess. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleGiveUp = async () => {
    if (busy || state.status !== 'playing' || wrongCount < GIVE_UP_AFTER) return;
    if (!window.confirm('Give up and reveal the hero?')) return;
    setBusy(true);
    setErrMsg('');
    try {
      const endpoint = mode === 'daily' ? '/api/daily/guess' : '/api/unlimited/guess';
      const payload = mode === 'daily'
        ? { game: 'blur', date: dateStr, giveUp: true, stateToken: state.stateToken }
        : { game: 'blur', puzzleId: state.stateToken, stateToken: state.stateToken, giveUp: true };
      const res = await api<any>(endpoint, { method: 'POST', body: JSON.stringify(payload) });
      if (!res.answer) throw new Error('Could not reveal the hero. Keep guessing!');
      const next: HeroState = {
        guesses: state.guesses,
        status: 'lost',
        gaveUp: true,
        clue: res.clue || state.clue,
        answer: res.answer,
        stateToken: res.stateToken || state.stateToken,
      };
      setState(next);
      if (mode === 'daily') saveDailyState(dateStr, 'blur', next);
      if (onComplete) onComplete({ status: 'lost', guesses: state.guesses.length, max: parGuesses }, next);
    } catch (e: any) {
      setErrMsg(e.message || 'Could not give up right now. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const copyShare = async () => {
    const text = buildGameShareText('blur', dayNumber, dateStr, { status: state.status, guesses: state.guesses.length, max: parGuesses });
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  return (
    <div className="card game-card" style={{ '--game-accent': '#f5b731', '--game-accent-soft': 'rgba(245, 183, 49, 0.16)' } as React.CSSProperties}>
      <div className="game-header">
        <div>
          <h2 className="game-title game-title-row">
            <span className="game-title-icon"><BlurIcon size={22} accent="#f5b731" /></span>
            Blurry Hero
          </h2>
          <p className="game-desc">
            Name the hero through the blur. <strong>Unlimited guesses</strong> (par {parGuesses}) — each miss sharpens the portrait, the team clue is up front, and give-up unlocks after {GIVE_UP_AFTER} misses.
          </p>
        </div>
        {mode === 'unlimited' && (
          <button className="btn btn-ghost btn-sm" type="button" onClick={() => { if (confirmDiscardRound(state.status === 'playing' && state.guesses.length > 0, 'Blurry Hero round')) onNewRound?.(); }}>
            <ResetIcon size={14} /> New Hero
          </button>
        )}
      </div>

      <div className="media-frame hero">
        {!imgErr ? (
          <img
            src={state.status !== 'playing' && state.clearImageUrl ? state.clearImageUrl : initialData.imageUrl}
            alt="Blurred Marvel character portrait"
            style={imgStyle}
            onError={() => setImgErr(true)}
          />
        ) : (
          <div style={{ height: '100%', display: 'grid', placeItems: 'center', padding: 20, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
            Portrait couldn&apos;t load right now.{state.clue ? ` Clue: ${state.clue}` : ''}
          </div>
        )}
      </div>

      <div className="guess-dots" role="img" aria-label={state.status === 'playing' ? `Guess ${state.guesses.length + 1}, par ${parGuesses}, unlimited guesses` : `Finished in ${state.guesses.length} guesses, par ${parGuesses}`}>
        {Array.from({ length: Math.max(parGuesses, Math.min(state.guesses.length, 12)) }).map((_, i) => {
          const g = state.guesses[i];
          const cls = g ? (g.correct ? 'win' : 'wrong') : '';
          return <div key={i} className={`guess-dot ${cls}`} title={i < parGuesses ? `Guess ${i + 1} of par ${parGuesses}` : `Guess ${i + 1} (past par)`} />;
        })}
      </div>
      <div style={{ textAlign: 'center', fontSize: 12, color: 'var(--text-muted)', marginBottom: 8 }}>
        {state.guesses.length} {state.guesses.length === 1 ? 'try' : 'tries'} · par {parGuesses} · unlimited guesses
      </div>
      {initialData.teamClue && state.status === 'playing' && (
        <div style={{ maxWidth: 520, margin: '0 auto 10px', textAlign: 'center', fontSize: 12, color: 'var(--text-muted)' }}>
          Team clue: <span style={{ color: 'var(--gold)', fontWeight: 700 }}>{initialData.teamClue}</span>
          {wrongCount < 2 ? ' • Hint unlocks after 2 wrong guesses' : ''}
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
          noun="hero"
          buttonLabel={busy ? '…' : `Guess ${state.guesses.length + 1}`}
        />
      )}

      {state.status === 'playing' && wrongCount >= GIVE_UP_AFTER && (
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
              ? `Identified in ${state.guesses.length} guess${state.guesses.length === 1 ? '' : 'es'} (par ${parGuesses})!`
              : `Gave up after ${state.guesses.length} guesses`}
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
