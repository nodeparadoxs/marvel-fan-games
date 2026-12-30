import React, { useState, useEffect } from 'react';
import { FrameIcon, LockIcon, UnlockIcon, ResetIcon, SparklesIcon, CopyIcon, CheckBadgeIcon, type GameMeta } from '../components/Icons';
import { NextGameButton } from '../components/GameFlow';
import { AutocompleteInput, type AcOption } from '../components/AutocompleteInput';
import { api } from '../lib/api';
import { inspectFrameImage } from '../lib/frameQuality';
import type { CatalogMovie, MovieFeedback } from '../lib/types';
import { loadDailyState, saveDailyState, buildGameShareText, confirmDiscardRound, loadUnlimitedState, saveUnlimitedState } from '../lib/storage';

interface GuessItem { id: string; title: string; correct: boolean; feedback?: MovieFeedback; }

interface FrameClue { url: string; hint?: string; clearUrl?: string }

interface FrameState {
  guesses: GuessItem[];
  status: 'playing' | 'won' | 'lost';
  frame1Hint?: string;
  frame2Url?: string;
  frame2ClearUrl?: string;
  frame2Hint?: string;
  frameClues?: FrameClue[];
  answer?: { id: string; title: string; year: number; mediaType: string; phase: string };
  stateToken?: string;
}

interface Props {
  mode: 'daily' | 'unlimited';
  dateStr: string;
  dayNumber?: number;
  movies: CatalogMovie[];
  initialData: { frame1Url: string; maxGuesses: number; bonusAfterWrong: number; puzzleId?: string; stateToken?: string; framePoolSize?: number; framePoolPosition?: number; frameCount?: number };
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
  const roundKey = initialData.stateToken || initialData.puzzleId || '';
  const multiFrame = mode === 'unlimited' && Number.isInteger(initialData.frameCount) && (initialData.frameCount || 0)>1;
  const frameCount = multiFrame ? Math.min(4, initialData.frameCount || 2) : 2;

  const getInitial = (): FrameState => {
    if (mode === 'daily') {
      const saved = loadDailyState<FrameState>(dateStr, 'frame') || (restoredState && Array.isArray(restoredState.guesses) ? restoredState : null);
      if (saved && (saved.stateToken || saved.status !== 'playing' || saved.guesses.length === 0)) {
        return { ...saved, stateToken: saved.stateToken || initialData.stateToken };
      }
      return { guesses: [], status: 'playing', stateToken: initialData.stateToken };
    }
    return loadUnlimitedState<FrameState>('frame', roundKey) || { guesses: [], status: 'playing', stateToken: roundKey };
  };

  const [state, setState] = useState<FrameState>(getInitial);
  const [activeFrame, setActiveFrame] = useState<number>(1);
  const [busy, setBusy] = useState(false);
  const [imgErr, setImgErr] = useState(false);
  const [imageRetry, setImageRetry] = useState(0);
  const [visual, setVisual] = useState<{key:string;status:'loading'|'ready'|'blank'|'error'|'timeout'}>({key:'',status:'loading'});
  const [brighten, setBrighten] = useState(false);
  const [errMsg, setErrMsg] = useState('');
  const [unlockedToast, setUnlockedToast] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setState(getInitial());
    setActiveFrame(1);
    setImgErr(false);
    setImageRetry(0);
    setErrMsg('');
    setUnlockedToast(false);
    setCopied(false);
  }, [mode, dateStr, initialData.frame1Url, roundKey, restoredState?.status]);

  useEffect(() => { if (mode === 'unlimited') saveUnlimitedState('frame', roundKey, state); }, [mode, roundKey, state]);

  const wrongCount = state.guesses.filter((g) => !g.correct).length;
  const hasFrame2 = Boolean(state.frame2Url || state.frame2ClearUrl);
  const availableFrames = multiFrame ? 1 + (state.frameClues?.length || 0) : hasFrame2 ? 2 : 1;
  const usedIds = new Set(state.guesses.map((g) => g.id));

  const options: AcOption[] = movies
    .filter((m) => !usedIds.has(m.id))
    .map((m) => ({
      id: m.id,
      label: m.title,
      meta: `${m.year} • ${m.media_type === 'show' ? 'Series' : 'Film'}`,
      search: `${m.title}, ${m.year}`,
    }));

  const handleGuess = async (opt: AcOption) => {
    if (busy || state.status !== 'playing') return;
    setBusy(true);
    setErrMsg('');
    try {
      const endpoint = mode === 'daily' ? '/api/daily/guess' : '/api/unlimited/guess';
      const payload = mode === 'daily'
        ? { game: 'frame', date: dateStr, movieId: opt.id, stateToken: state.stateToken }
        : { game: 'frame', puzzleId: state.stateToken, stateToken: state.stateToken, movieId: opt.id };
      const res = await api<any>(endpoint, { method: 'POST', body: JSON.stringify(payload) });

      const nextGuesses: GuessItem[] = [
        ...state.guesses,
        { id: opt.id, title: opt.label, correct: res.correct, feedback: res.feedback },
      ];
      const nextStatus: FrameState['status'] = res.correct ? 'won' : res.finished ? 'lost' : 'playing';
      const nextClues = Array.isArray(res.frameClues) ? res.frameClues as FrameClue[] : state.frameClues;
      const nextAvailable = multiFrame ? 1 + (nextClues?.length || 0) : (res.frame2Url || res.frame2ClearUrl || hasFrame2) ? 2 : 1;
      const newlyUnlocked = nextAvailable > availableFrames;

      const next: FrameState = {
        guesses: nextGuesses,
        status: nextStatus,
        frame1Hint: res.frame1Hint || state.frame1Hint,
        frame2Url: res.frame2Url || state.frame2Url,
        frame2ClearUrl: res.frame2ClearUrl || state.frame2ClearUrl,
        frame2Hint: res.frame2Hint || state.frame2Hint,
        frameClues: nextClues,
        answer: res.answer || state.answer,
        stateToken: res.stateToken || state.stateToken,
      };
      setState(next);
      if (mode === 'daily') saveDailyState(dateStr, 'frame', next);
      if (newlyUnlocked && nextStatus === 'playing') {
        setActiveFrame(nextAvailable);
        setImgErr(false);
        setImageRetry(0);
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

  // Daily retains the original two-frame flow. Unlimited uses the sealed
  // scene sequence, showing each new clue as soon as it unlocks.
  const activeClue = multiFrame && activeFrame>1 ? state.frameClues?.[activeFrame-2] : undefined;
  const currentUrl = activeClue
    ? (state.status !== 'playing' && activeClue.clearUrl ? activeClue.clearUrl : activeClue.url)
    : activeFrame === 2 && hasFrame2
      ? (state.status !== 'playing' && state.frame2ClearUrl ? state.frame2ClearUrl : state.frame2Url || state.frame2ClearUrl)
      : initialData.frame1Url;
  const imageKey = currentUrl + ':' + imageRetry;
  const visualStatus = visual.key === imageKey ? visual.status : 'loading';
  const unlimited = mode === 'unlimited';
  const visualUnavailable = unlimited && (visualStatus === 'blank' || visualStatus === 'error' || visualStatus === 'timeout');
  useEffect(() => {
    if (!unlimited || visualStatus !== 'loading') return;
    const timer = window.setTimeout(() => setVisual(prev => prev.key === imageKey && prev.status !== 'loading' ? prev : {key:imageKey,status:'timeout'}), 12000);
    return () => window.clearTimeout(timer);
  }, [unlimited, imageKey, visualStatus]);
  useEffect(() => { setBrighten(false); }, [imageKey]);
  const retryImage = () => {
    setImgErr(false);setVisual({key:'',status:'loading'});setImageRetry(n=>n+1);
  };
  const currentHint = activeFrame===1 ? state.frame1Hint : multiFrame ? activeClue?.hint : state.frame2Hint;
  const unlockAt = (frame:number) => multiFrame ? (frame-1)*2 : bonusAfter;

  return (
    <div className="card game-card" style={{ '--game-accent': '#e62429', '--game-accent-soft': 'rgba(230, 36, 41, 0.16)' } as React.CSSProperties}>
      <div className="game-header">
        <div>
          <h2 className="game-title game-title-row">
            <span className="game-title-icon"><FrameIcon size={22} accent="#e62429" /></span> Frame Guess
          </h2>
          <p className="game-desc">
            Name the Marvel movie or show from an obscure scene.
            {multiFrame ? <> <strong>Every 2 wrong guesses</strong> reveals another scene ({frameCount} total this round). Hints unlock after 3 misses.</> : <> <strong>3 wrong guesses</strong> unlocks a hint; <strong>5 wrong guesses</strong> unlocks Frame 2 (a side-crop clue; full frame reveals at the end).</>}
          </p>
          {mode === 'unlimited' && initialData.framePoolSize && (
            <div className="frame-pool-progress" aria-label="Frame shuffle progress">
              <span>SHUFFLED POOL</span><b>{initialData.framePoolPosition || 1} / {initialData.framePoolSize} titles</b><small>No repeats until the pool resets</small>
              <span className="frame-pool-track" aria-hidden="true"><i style={{ width: `${100 * (initialData.framePoolPosition || 1) / initialData.framePoolSize}%` }} /></span>
            </div>
          )}
        </div>
        {mode === 'unlimited' && (
          <button className="btn btn-ghost btn-sm" type="button" disabled={busy} onClick={() => { if (confirmDiscardRound(state.status === 'playing' && state.guesses.length > 0, 'Frame Guess round')) onNewRound?.(); }}>
            <ResetIcon size={14} /> New Frame
          </button>
        )}
      </div>

      <div className={`frame-switcher${multiFrame?' frame-switcher-multi':''}`} aria-label="Scene clues">
        {Array.from({length:frameCount},(_,i)=>{
          const frame=i+1, unlocked=frame<=availableFrames;
          const remaining=frame===1?0:Math.max(0,unlockAt(frame)-wrongCount);
          return <button key={frame} type="button" className={`frame-tab ${activeFrame===frame?'active':''} ${unlocked?'':'locked'}`}
            aria-pressed={activeFrame===frame} disabled={!unlocked}
            aria-label={unlocked?`Frame ${frame}`:`Frame ${frame}, unlocks after ${remaining} more wrong guesses`}
            onClick={()=>{if(frame===activeFrame)return;setActiveFrame(frame);setImgErr(false);setVisual({key:'',status:'loading'});setImageRetry(0);setUnlockedToast(false)}}>
            {frame>1 && (unlocked?<UnlockIcon size={12}/>:<LockIcon size={12}/>)}
            <span>Frame {frame}</span>{!unlocked && <small>{multiFrame?`${remaining} miss${remaining===1?'':'es'}`:`(${remaining} wrong until unlock)`}</small>}
          </button>;
        })}
      </div>

      {unlockedToast && state.status === 'playing' && (
        <div style={{ maxWidth: 640, margin: '0 auto 10px', padding: '8px 12px', borderRadius: 10, background: 'var(--gold-soft)', border: '1px solid rgba(245,183,49,0.45)', color: 'var(--gold)', fontSize: 12, fontWeight: 700, textAlign: 'center' }}>
          <SparklesIcon size={14} style={{ verticalAlign: -2, marginRight: 5 }} /> {multiFrame ? `Frame ${activeFrame} unlocked from the same title!` : 'Bonus Frame 2 unlocked from the same title!'}
        </div>
      )}

      <div className={`media-frame landscape${unlimited?' unlimited-frame':''}`}>
        {!imgErr && !visualUnavailable ? (
          <>
            <img
              key={imageKey}
              src={imageRetry ? `${currentUrl}?retry=${imageRetry}` : currentUrl}
              alt="Obscure Marvel movie or show frame"
              className={unlimited ? (visualStatus === 'loading' ? 'frame-awaiting' : brighten ? 'frame-brightened' : '') : undefined}
              onLoad={e => { if (unlimited) setVisual({key:imageKey,status:inspectFrameImage(e.currentTarget)}); }}
              onError={() => { setImgErr(true); if (unlimited) setVisual({key:imageKey,status:'error'}); }}
            />
            {unlimited && visualStatus === 'loading' && <div className="frame-loading" role="status"><div className="frame-spinner"/><b>Loading scene…</b><small>Preparing the visual clue</small><button className="btn btn-ghost btn-sm" type="button" disabled={busy} onClick={() => onNewRound?.()}>Skip frame</button></div>}
          </>
        ) : (
          <div className="frame-image-fallback" role="status">
            <p>{visualStatus === 'blank' ? 'This scene is blank or too dark to play.' : visualStatus === 'timeout' ? 'The scene is taking too long to load.' : 'Image couldn’t load right now.'}{currentHint ? ` Clue: ${currentHint}` : ''}</p>
            <div>
              <button className="btn btn-ghost btn-sm" type="button" onClick={retryImage}>Retry image</button>
              {unlimited && <button className="btn btn-ghost btn-sm" type="button" disabled={busy} onClick={() => onNewRound?.()}>Skip frame</button>}
            </div>
          </div>
        )}
      </div>
      {unlimited && visualStatus === 'ready' && !imgErr && <div className="frame-quality-actions">
        <button type="button" className="btn btn-ghost btn-sm" aria-pressed={brighten} onClick={()=>setBrighten(v=>!v)}>{brighten?'Original brightness':'Brighten scene'}</button>
        <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => onNewRound?.()}>Skip unclear scene</button>
      </div>}

      <div className="guess-dots" aria-label="Guess tracker">
        {Array.from({ length: maxGuesses }).map((_, i) => {
          const g = state.guesses[i];
          const unlock = i >= bonusAfter;
          const cls = g ? (g.correct ? 'win' : 'wrong') : unlock ? 'bonus' : '';
          return (
            <div
              key={i}
              className={`guess-dot ${cls}`}
              title={multiFrame && i>0 && i%2===0 && i/2<frameCount ? `Frame ${i/2+1} unlocks after ${i} wrong guesses` : i===bonusAfter && !multiFrame ? (hasFrame2?'Frame 2 unlocked':'Frame 2 unlocks after 5 wrong guesses') : `Guess ${i+1} of ${maxGuesses}`}
            />
          );
        })}
      </div>

      {wrongCount >= 3 && state.status === 'playing' && currentHint && (
        <div style={{ maxWidth: 560, margin: '0 auto 10px', textAlign: 'center', fontSize: 12, color: 'var(--text-muted)' }}>
          Hint: <span style={{ color: 'var(--gold)', fontWeight: 600 }}>{currentHint}</span>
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
          placeholder="Type a movie or show…"
          disabled={busy || unlimited && visualStatus !== 'ready'}
          onSelect={handleGuess}
          noun="movie or show"
          buttonLabel={busy ? '…' : `Guess ${state.guesses.length + 1}/${maxGuesses}`}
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
