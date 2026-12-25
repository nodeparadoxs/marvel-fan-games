import React, { useState, useEffect } from 'react';
import { MessageSquareQuote, RefreshCw, CheckCircle2, XCircle } from 'lucide-react';
import { api } from '../lib/api';
import { loadDailyState, saveDailyState } from '../lib/storage';

interface QuoteItem { id: string; prefix: string; suffix: string; options: string[]; }
interface QuoteAns { picked: number; correctIndex: number; correct: boolean; missingPhrase: string; characterName: string; sourceTitle: string; year: number; }
interface QuoteState { index: number; answers: Record<string, QuoteAns>; finished: boolean; }

interface Props {
  mode: 'daily' | 'unlimited';
  dateStr: string;
  quotes: QuoteItem[];
  onComplete?: (res: { status: 'won' | 'lost'; score: number; max: number }) => void;
  onNewRound?: () => void;
}

export function QuoteGame({ mode, dateStr, quotes, onComplete, onNewRound }: Props) {
  const [state, setState] = useState<QuoteState>(() => {
    if (mode === 'daily') return loadDailyState<QuoteState>(dateStr, 'quote') || { index: 0, answers: {}, finished: false };
    return { index: 0, answers: {}, finished: false };
  });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (mode === 'daily') setState(loadDailyState<QuoteState>(dateStr, 'quote') || { index: 0, answers: {}, finished: false });
    else setState({ index: 0, answers: {}, finished: false });
  }, [mode, dateStr, quotes[0]?.id]);

  const current = quotes[state.index];
  const curAns = current ? state.answers[current.id] : undefined;
  const totalCorrect = Object.values(state.answers).filter((a) => a.correct).length;

  const pick = async (optionIndex: number) => {
    if (!current || curAns || busy) return;
    setBusy(true);
    try {
      const endpoint = mode === 'daily' ? '/api/daily/guess' : '/api/unlimited/guess';
      const payload = mode === 'daily'
        ? { game: 'quote', date: dateStr, quoteId: current.id, optionIndex }
        : { game: 'quote', quoteId: current.id, optionIndex };
      const res = await api<any>(endpoint, { method: 'POST', body: JSON.stringify(payload) });
      const next: QuoteState = {
        ...state,
        answers: {
          ...state.answers,
          [current.id]: { picked: optionIndex, correctIndex: res.correctIndex, correct: res.correct, missingPhrase: res.missingPhrase, characterName: res.characterName, sourceTitle: res.sourceTitle, year: res.year },
        },
      };
      setState(next);
      if (mode === 'daily') saveDailyState(dateStr, 'quote', next);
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
      if (onComplete) onComplete({ status: totalCorrect >= 3 ? 'won' : 'lost', score: totalCorrect, max: quotes.length });
    }
  };

  if (!current && !state.finished) return null;

  return (
    <div className="card game-card">
      <div className="game-header">
        <div>
          <h2 className="game-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <MessageSquareQuote size={22} color="#22c55e" /> Finish the Quote
          </h2>
          <p className="game-desc">Complete 5 iconic Marvel movie & show quotes to keep your streak alive.</p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span className="streak-pill" style={{ cursor: 'default' }}>Score: {totalCorrect}/{quotes.length}</span>
          {mode === 'unlimited' && (
            <button className="btn btn-ghost btn-sm" onClick={onNewRound}><RefreshCw size={14} /> New Quotes</button>
          )}
        </div>
      </div>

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
          {mode === 'unlimited' && (
            <button className="btn btn-gold btn-sm" style={{ marginTop: 14 }} onClick={onNewRound}>
              <RefreshCw size={14} /> Next 5 Quotes
            </button>
          )}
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
              let cls = 'opt-btn';
              if (curAns) {
                if (idx === curAns.correctIndex) cls += ' correct';
                else if (idx === curAns.picked) cls += ' wrong';
              }
              return (
                <button key={idx} type="button" className={cls} disabled={Boolean(curAns) || busy} onClick={() => pick(idx)}>
                  {opt}
                </button>
              );
            })}
          </div>

          {curAns && (
            <div style={{ marginTop: 14, padding: 13, borderRadius: 12, background: curAns.correct ? 'var(--green-soft)' : 'var(--red-soft)', border: `1px solid ${curAns.correct ? 'rgba(34,197,94,0.4)' : 'rgba(230,36,41,0.4)'}` }}>
              <div style={{ fontWeight: 800, fontSize: 13 }}>
                {curAns.correct ? '✓ Spot on!' : '✕ Wrong line!'} — {curAns.characterName}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                {curAns.sourceTitle} ({curAns.year})
              </div>
              <button className="btn btn-primary btn-sm" style={{ marginTop: 10 }} onClick={advance}>
                {state.index + 1 < quotes.length ? 'Next Quote →' : 'See Final Score'}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
