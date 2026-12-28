import React, { useState, useEffect } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import { QuoteIcon, ResetIcon, CopyIcon, CheckBadgeIcon, type GameMeta } from '../components/Icons';
import { NextGameButton } from '../components/GameFlow';
import { api } from '../lib/api';
import { loadDailyState, saveDailyState, buildGameShareText, confirmDiscardRound, loadUnlimitedState, saveUnlimitedState } from '../lib/storage';

interface QuoteItem { id: string; prefix: string; suffix: string; options: string[]; }
interface QuoteAns { picked: number; correctIndex: number; correct: boolean; missingPhrase: string; characterName: string; sourceTitle: string; year: number; }
interface QuoteState { index: number; answers: Record<string, QuoteAns>; finished: boolean; stateToken?: string; }

interface Props {
  mode: 'daily' | 'unlimited';
  dateStr: string;
  dayNumber?: number;
  quotes: QuoteItem[];
  restoredState?: QuoteState | null;
  stateToken?: string;
  puzzleId?: string;
  onComplete?: (res: { status: 'won' | 'lost'; score: number; max: number }, state: QuoteState) => void;
  onNewRound?: () => void;
  onNextGame?: () => void;
  nextGame?: GameMeta | null;
  allDone?: boolean;
  onBragFull?: () => void;
}

export function QuoteGame({ mode, dateStr, dayNumber = 1, quotes, restoredState, stateToken, puzzleId, onComplete, onNewRound, onNextGame, nextGame, allDone, onBragFull }: Props) {
  const roundKey = stateToken || puzzleId || '';
  const getInitial = (): QuoteState => {
    if (mode === 'daily') {
      const saved = loadDailyState<QuoteState>(dateStr, 'quote') || (restoredState && restoredState.answers ? restoredState : null);
      if (saved && (saved.stateToken || saved.finished || Object.keys(saved.answers).length === 0)) {
        return { ...saved, stateToken: saved.stateToken || stateToken };
      }
      return { index: 0, answers: {}, finished: false, stateToken };
    }
    return loadUnlimitedState<QuoteState>('quote', roundKey) || { index: 0, answers: {}, finished: false, stateToken: roundKey };
  };

  const [state, setState] = useState<QuoteState>(getInitial);
  const [busy, setBusy] = useState(false);
  const [errMsg, setErrMsg] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setState(getInitial());
    setErrMsg('');
    setCopied(false);
  }, [mode, dateStr, quotes[0]?.id, restoredState?.finished]);

  useEffect(() => { if (mode === 'unlimited') saveUnlimitedState('quote', roundKey, state); }, [mode, roundKey, state]);

  const current = quotes[state.index];
  const curAns = current ? state.answers[current.id] : undefined;
  const totalCorrect = Object.values(state.answers).filter((a) => a.correct).length;

  const pick = async (optionIndex: number) => {
    if (!current || curAns || busy) return;
    setBusy(true);
    setErrMsg('');
    try {
      const endpoint = mode === 'daily' ? '/api/daily/guess' : '/api/unlimited/guess';
      const payload = mode === 'daily'
        ? { game: 'quote', date: dateStr, quoteId: current.id, optionIndex, stateToken: state.stateToken }
        : { game: 'quote', quoteId: current.id, optionIndex, puzzleId: state.stateToken, stateToken: state.stateToken };
      const res = await api<any>(endpoint, { method: 'POST', body: JSON.stringify(payload) });
      const next: QuoteState = {
        ...state,
        stateToken: res.stateToken || state.stateToken,
        answers: {
          ...state.answers,
          [current.id]: { picked: optionIndex, correctIndex: res.correctIndex, correct: res.correct, missingPhrase: res.missingPhrase, characterName: res.characterName, sourceTitle: res.sourceTitle, year: res.year },
        },
      };
      setState(next);
      if (mode === 'daily') saveDailyState(dateStr, 'quote', next);
    } catch (e: any) {
      setErrMsg(e.message || 'Could not check quote. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const advance = () => {
    if (state.index + 1 < quotes.length) {
      const next = { ...state, index: state.index + 1 };
      setState(next);
      if (mode === 'daily') saveDailyState(dateStr, 'quote', next);
    } else {
      const next = { ...state, finished: true };
      setState(next);
      if (mode === 'daily') saveDailyState(dateStr, 'quote', next);
      if (onComplete) onComplete({ status: totalCorrect >= 3 ? 'won' : 'lost', score: totalCorrect, max: quotes.length }, next);
    }
  };

  const copyShare = async () => {
    const text = buildGameShareText('quote', dayNumber, dateStr, { score: totalCorrect, max: quotes.length });
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  if (!current && !state.finished) return null;

  return (
    <div className="card game-card" style={{ '--game-accent': '#22c55e', '--game-accent-soft': 'rgba(34, 197, 94, 0.16)' } as React.CSSProperties}>
      <div className="game-header">
        <div>
          <h2 className="game-title game-title-row">
            <span className="game-title-icon"><QuoteIcon size={22} accent="#22c55e" /></span> Finish the Quote
          </h2>
          <p className="game-desc">Complete 5 iconic Marvel movie &amp; show quotes. Score <strong>3+</strong> to win the game.</p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span className="streak-pill" style={{ cursor: 'default' }}>Score: {totalCorrect}/{Object.keys(state.answers).length} so far</span>
          {mode === 'unlimited' && (
            <button className="btn btn-ghost btn-sm" type="button" onClick={() => { if (confirmDiscardRound(!state.finished && Object.keys(state.answers).length > 0, 'Quotes set')) onNewRound?.(); }}><ResetIcon size={14} /> New Quotes</button>
          )}
        </div>
      </div>

      {errMsg && (
        <div role="alert" style={{ marginBottom: 12, padding: '8px 12px', borderRadius: 8, background: 'var(--red-soft)', border: '1px solid rgba(230,36,41,0.45)', color: '#ff8a8e', fontSize: 12 }}>
          {errMsg}
        </div>
      )}

      {state.finished ? (
        <div className={`result-banner ${totalCorrect >= 3 ? 'win' : 'loss'}`}>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 34, fontWeight: 800 }}>
            {totalCorrect} / {quotes.length}
          </div>
          <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>
            {totalCorrect === 5 ? 'I understood EVERY reference!' : totalCorrect >= 3 ? 'Strong script memory.' : 'Brush up on those one-liners!'}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, textAlign: 'left', marginTop: 14 }}>
            {quotes.map((q) => {
              const a = state.answers[q.id];
              return (
                <div key={q.id} style={{ fontSize: 12, padding: '8px 10px', borderRadius: 8, background: 'rgba(0,0,0,0.28)', display: 'flex', gap: 8, alignItems: 'center' }}>
                  {a?.correct ? <CheckCircle2 size={15} color="#4ade80" style={{ flexShrink: 0 }} /> : <XCircle size={15} color="#ff6b70" style={{ flexShrink: 0 }} />}
                  <div>
                    <span>&ldquo;{q.prefix} <strong>{a?.missingPhrase}</strong> {q.suffix}&rdquo;</span>
                    <div style={{ color: 'var(--text-dim)', fontSize: 11 }}>{a?.characterName} — {a?.sourceTitle} ({a?.year})</div>
                  </div>
                </div>
              );
            })}
          </div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap', marginTop: 14 }}>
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
                <ResetIcon size={14} /> Next 5 Quotes
              </button>
            )}
          </div>
        </div>
      ) : (
        <div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 700, marginBottom: 10 }}>
            Quote {state.index + 1} of {quotes.length}
          </div>

          <blockquote style={{ margin: '0 0 16px', padding: '20px 22px', borderRadius: 14, background: 'linear-gradient(135deg, rgba(230,36,41,0.1) 0%, rgba(25,31,48,0.95) 100%)', borderLeft: '4px solid var(--red)', fontSize: 20, lineHeight: 1.5, fontStyle: 'italic', fontWeight: 600 }}>
            &ldquo;{current.prefix}{' '}
            <span style={{ color: curAns ? '#4ade80' : 'var(--gold)', borderBottom: '2px dashed currentColor', padding: '0 6px', fontStyle: 'normal' }}>
              {curAns ? curAns.missingPhrase : '___________'}
            </span>
            {current.suffix ? ` ${current.suffix}` : ''}&rdquo;
          </blockquote>

          <div className="opt-grid">
            {current.options.map((opt, idx) => {
              const letter = String.fromCharCode(65 + idx);
              let cls = 'opt-btn';
              if (curAns) {
                if (idx === curAns.correctIndex) cls += ' correct';
                else if (idx === curAns.picked) cls += ' wrong';
              }
              return (
                <button
                  key={idx}
                  type="button"
                  className={cls}
                  aria-label={`Option ${letter}: ${opt}`}
                  disabled={Boolean(curAns) || busy}
                  onClick={() => pick(idx)}
                >
                  <strong style={{ color: 'var(--gold)', marginRight: 8 }} aria-hidden="true">{letter}.</strong>
                  <span>{opt}</span>
                  {curAns && idx === curAns.correctIndex && <span aria-hidden="true"> ✓</span>}
                  {curAns && idx === curAns.picked && idx !== curAns.correctIndex && <span aria-hidden="true"> ✕</span>}
                </button>
              );
            })}
          </div>

          {curAns && (
            <div style={{ marginTop: 14, padding: 13, borderRadius: 12, background: curAns.correct ? 'var(--green-soft)' : 'var(--red-soft)', border: `1px solid ${curAns.correct ? 'rgba(34,197,94,0.4)' : 'rgba(230,36,41,0.4)'}` }}>
              <div style={{ fontWeight: 800, fontSize: 13 }}>
                {curAns.correct ? `✓ Spot on — “${curAns.missingPhrase}”` : `✕ Wrong line — correct answer: “${curAns.missingPhrase}”`} — {curAns.characterName}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                {curAns.sourceTitle} ({curAns.year})
              </div>
              <button className="btn btn-primary btn-sm" type="button" style={{ marginTop: 10 }} onClick={advance}>
                {state.index + 1 < quotes.length ? 'Next Quote →' : 'See Final Score'}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
