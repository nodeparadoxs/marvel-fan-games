import React, { useState, useEffect } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import { TriviaIcon, ResetIcon, CopyIcon, CheckBadgeIcon, type GameMeta } from '../components/Icons';
import { NextGameButton } from '../components/GameFlow';
import { api } from '../lib/api';
import { loadDailyState, saveDailyState, buildGameShareText, confirmDiscardRound, loadUnlimitedState, saveUnlimitedState } from '../lib/storage';

interface TriviaQ { id: string; tier: 'easy' | 'medium' | 'hard' | 'deep'; question: string; options: string[]; franchise: string; }
interface AnswerRec { picked: number; correctIndex: number; correct: boolean; explanation: string; }
interface TriviaState { index: number; answers: Record<string, AnswerRec>; finished: boolean; stateToken?: string; }

interface Props {
  mode: 'daily' | 'unlimited';
  dateStr: string;
  dayNumber?: number;
  questions: TriviaQ[];
  restoredState?: TriviaState | null;
  stateToken?: string;
  puzzleId?: string;
  onComplete?: (res: { status: 'won' | 'lost'; score: number; max: number }, state: TriviaState) => void;
  onNewRound?: () => void;
  onNextGame?: () => void;
  nextGame?: GameMeta | null;
  allDone?: boolean;
  onBragFull?: () => void;
}

const TIER_LABELS = { easy: 'Easy', medium: 'Medium', hard: 'Hard', deep: 'Deep Knowledge' };

export function TriviaGame({ mode, dateStr, dayNumber = 1, questions, restoredState, stateToken, puzzleId, onComplete, onNewRound, onNextGame, nextGame, allDone, onBragFull }: Props) {
  const roundKey = stateToken || puzzleId || '';
  const getInitial = (): TriviaState => {
    if (mode === 'daily') {
      const saved = loadDailyState<TriviaState>(dateStr, 'trivia') || (restoredState && restoredState.answers ? restoredState : null);
      if (saved && (saved.stateToken || saved.finished || Object.keys(saved.answers).length === 0)) {
        return { ...saved, stateToken: saved.stateToken || stateToken };
      }
      return { index: 0, answers: {}, finished: false, stateToken };
    }
    return loadUnlimitedState<TriviaState>('trivia', roundKey) || { index: 0, answers: {}, finished: false, stateToken: roundKey };
  };

  const [state, setState] = useState<TriviaState>(getInitial);
  const [busy, setBusy] = useState(false);
  const [errMsg, setErrMsg] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setState(getInitial());
    setErrMsg('');
    setCopied(false);
  }, [mode, dateStr, questions[0]?.id, restoredState?.finished]);

  useEffect(() => { if (mode === 'unlimited') saveUnlimitedState('trivia', roundKey, state); }, [mode, roundKey, state]);

  const current = questions[state.index];
  const curAns = current ? state.answers[current.id] : undefined;
  const totalCorrect = Object.values(state.answers).filter((a) => a.correct).length;

  const pickOption = async (optionIndex: number) => {
    if (!current || curAns || busy) return;
    setBusy(true);
    setErrMsg('');
    try {
      const endpoint = mode === 'daily' ? '/api/daily/guess' : '/api/unlimited/guess';
      const payload = mode === 'daily'
        ? { game: 'trivia', date: dateStr, questionId: current.id, optionIndex, stateToken: state.stateToken }
        : { game: 'trivia', questionId: current.id, optionIndex, puzzleId: state.stateToken, stateToken: state.stateToken };
      const res = await api<any>(endpoint, { method: 'POST', body: JSON.stringify(payload) });
      const nextAnswers = {
        ...state.answers,
        [current.id]: { picked: optionIndex, correctIndex: res.correctIndex, correct: res.correct, explanation: res.explanation },
      };
      const next: TriviaState = { ...state, answers: nextAnswers, stateToken: res.stateToken || state.stateToken };
      setState(next);
      if (mode === 'daily') saveDailyState(dateStr, 'trivia', next);
    } catch (e: any) {
      setErrMsg(e.message || 'Could not submit answer. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const nextQuestion = () => {
    if (state.index + 1 < questions.length) {
      const next = { ...state, index: state.index + 1 };
      setState(next);
      if (mode === 'daily') saveDailyState(dateStr, 'trivia', next);
    } else {
      const next = { ...state, finished: true };
      setState(next);
      if (mode === 'daily') saveDailyState(dateStr, 'trivia', next);
      if (onComplete) onComplete({ status: totalCorrect >= 6 ? 'won' : 'lost', score: totalCorrect, max: questions.length }, next);
    }
  };

  const copyShare = async () => {
    const text = buildGameShareText('trivia', dayNumber, dateStr, { score: totalCorrect, max: questions.length });
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  if (!current && !state.finished) return null;

  return (
    <div className="card game-card" style={{ '--game-accent': '#a855f7', '--game-accent-soft': 'rgba(168, 85, 247, 0.16)' } as React.CSSProperties}>
      <div className="game-header">
        <div>
          <h2 className="game-title game-title-row">
            <span className="game-title-icon"><TriviaIcon size={22} accent="#a855f7" /></span> MCU Trivia
          </h2>
          <p className="game-desc">{mode === 'daily' ? '10 questions today' : '10 questions per set'}: <strong>3 Easy</strong>, <strong>3 Medium</strong>, <strong>3 Hard</strong>, <strong>1 Deep Knowledge</strong>. Score <strong>6+</strong> to win.</p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span className="streak-pill" style={{ cursor: 'default' }}>Score: {totalCorrect}/{Object.keys(state.answers).length} so far</span>
          {mode === 'unlimited' && (
            <button className="btn btn-ghost btn-sm" type="button" onClick={() => { if (confirmDiscardRound(!state.finished && Object.keys(state.answers).length > 0, 'Trivia set')) onNewRound?.(); }}><ResetIcon size={14} /> New Set</button>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', gap: 5, marginBottom: 16, flexWrap: 'wrap' }}>
        {questions.map((q, idx) => {
          const a = state.answers[q.id];
          const bg = a ? (a.correct ? 'var(--green)' : 'var(--red)') : idx === state.index && !state.finished ? 'var(--gold)' : 'rgba(255,255,255,0.12)';
          return <div key={q.id} style={{ flex: 1, minWidth: 16, height: 6, borderRadius: 99, background: bg }} title={`Q${idx + 1} (${TIER_LABELS[q.tier]})`} />;
        })}
      </div>

      {errMsg && (
        <div role="alert" style={{ marginBottom: 12, padding: '8px 12px', borderRadius: 8, background: 'var(--red-soft)', border: '1px solid rgba(230,36,41,0.45)', color: '#ff8a8e', fontSize: 12 }}>
          {errMsg}
        </div>
      )}

      {state.finished ? (
        <div className={`result-banner ${totalCorrect >= 6 ? 'win' : 'loss'}`}>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 34, fontWeight: 800 }}>
            {totalCorrect} / {questions.length}
          </div>
          <div style={{ fontSize: 14, color: 'var(--text-muted)', marginTop: 4 }}>
            {totalCorrect === 10 ? 'Sorcerer Supreme level mastery!' : totalCorrect >= 8 ? 'True Avenger-level knowledge.' : totalCorrect >= 6 ? 'Solid run — Shield clearance granted.' : 'Time for a Phase 1–5 rewatch!'}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, textAlign: 'left', marginTop: 14 }}>
            {questions.map((q, i) => {
              const a = state.answers[q.id];
              return (
                <div key={q.id} style={{ fontSize: 12, padding: '7px 10px', borderRadius: 8, background: 'rgba(0,0,0,0.28)', display: 'flex', gap: 8, alignItems: 'center' }}>
                  {a?.correct ? <CheckCircle2 size={15} color="#4ade80" style={{ flexShrink: 0 }} /> : <XCircle size={15} color="#ff6b70" style={{ flexShrink: 0 }} />}
                  <span className={`tier-badge tier-${q.tier}`} style={{ fontSize: 9, padding: '1px 6px' }}>{q.tier}</span>
                  <span>Q{i + 1}: {q.question}</span>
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
                <ResetIcon size={14} /> Play Another 10
              </button>
            )}
          </div>
        </div>
      ) : (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <span className={`tier-badge tier-${current.tier}`}>{TIER_LABELS[current.tier]}</span>
            <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 700 }}>
              Question {state.index + 1} of {questions.length} • {current.franchise}
            </span>
          </div>

          <h3 style={{ margin: '6px 0 4px', fontSize: 19, lineHeight: 1.38, fontWeight: 700 }}>
            {current.question}
          </h3>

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
                  onClick={() => pickOption(idx)}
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
              <div style={{ fontWeight: 800, fontSize: 13, marginBottom: 3 }}>
                {curAns.correct ? `✓ Correct — ${current.options[curAns.correctIndex]}` : `✕ Not quite — correct answer: ${current.options[curAns.correctIndex]}`}
              </div>
              <div style={{ fontSize: 13, color: 'var(--text)' }}>{curAns.explanation}</div>
              <button className="btn btn-primary btn-sm" type="button" style={{ marginTop: 10 }} onClick={nextQuestion}>
                {state.index + 1 < questions.length ? 'Next Question →' : 'See Final Score'}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
