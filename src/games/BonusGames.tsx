import React, { useState, useEffect, useCallback } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import { WhoSaidIcon, EmojiPlotIcon, CastingIcon, ResetIcon, type IconProps } from '../components/Icons';
import { api } from '../lib/api';
import type { BonusKey } from '../lib/types';
import { confirmDiscardRound, loadUnlimitedState, saveUnlimitedState } from '../lib/storage';

export const BONUS_META: Array<{
  key: BonusKey;
  label: string;
  desc: string;
  accent: string;
  Icon: React.ComponentType<IconProps>;
}> = [
  { key: 'whosaid', label: 'Who Said It?', desc: 'Read the line, name the speaker. 5 quotes.', accent: '#22c55e', Icon: WhoSaidIcon },
  { key: 'emoji', label: 'Emoji Plot', desc: 'Guess the film from its emoji plot. 5 films.', accent: '#f5b731', Icon: EmojiPlotIcon },
  { key: 'casting', label: 'Cast the Hero', desc: 'Match the hero to the actor who plays them. 5 heroes.', accent: '#a855f7', Icon: CastingIcon },
];

interface BonusItem { id: string; prompt: string; sub?: string; options: string[] }
interface BonusAns { picked: number; correctIndex: number; correct: boolean; detail: string }

export function BonusGame({ game }: { game: BonusKey }) {
  const meta = BONUS_META.find((b) => b.key === game)!;
  const [items, setItems] = useState<BonusItem[]>([]);
  const [token, setToken] = useState('');
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, BonusAns>>({});
  const [finished, setFinished] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errMsg, setErrMsg] = useState('');
  const [loading, setLoading] = useState(true);

  // Restore an in-progress bonus round when switching bonus tabs and back.
  useEffect(() => {
    const saved = loadUnlimitedState<any>(`bonus-${game}`, 'current');
    if (saved && Array.isArray(saved.items) && saved.items.length > 0) {
      setItems(saved.items); setToken(saved.token || ''); setIndex(saved.index || 0);
      setAnswers(saved.answers || {}); setFinished(Boolean(saved.finished)); setLoading(false);
      return;
    }
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game]);

  useEffect(() => {
    if (items.length > 0) saveUnlimitedState(`bonus-${game}`, 'current', { items, token, index, answers, finished });
  }, [game, items, token, index, answers, finished]);

  const load = useCallback(async (exclude?: string) => {
    setLoading(true);
    setErrMsg('');
    try {
      const q = exclude ? `&exclude=${encodeURIComponent(exclude)}` : '';
      const data = await api<any>(`/api/bonus/new?game=${game}${q}`);
      setItems(data.items || []);
      setToken(data.stateToken || data.puzzleId || '');
      setIndex(0);
      setAnswers({});
      setFinished(false);
    } catch (e: any) {
      setErrMsg(e.message || 'Could not load this bonus game.');
    } finally {
      setLoading(false);
    }
  }, [game]);


  const current = items[index];
  const curAns = current ? answers[current.id] : undefined;
  const score = Object.values(answers).filter((a) => a.correct).length;
  const answeredCount = Object.keys(answers).length;

  const pick = async (optionIndex: number) => {
    if (!current || curAns || busy) return;
    setBusy(true);
    setErrMsg('');
    try {
      const res = await api<any>('/api/bonus/guess', {
        method: 'POST',
        body: JSON.stringify({ game, itemId: current.id, optionIndex, stateToken: token }),
      });
      setToken(res.stateToken || token);
      setAnswers((prev) => ({
        ...prev,
        [current.id]: { picked: optionIndex, correctIndex: res.correctIndex, correct: res.correct, detail: res.detail || '' },
      }));
    } catch (e: any) {
      setErrMsg(e.message || 'Could not check that answer.');
    } finally {
      setBusy(false);
    }
  };

  const advance = () => {
    if (index + 1 < items.length) setIndex(index + 1);
    else setFinished(true);
  };

  const newRound = () => {
    if (!confirmDiscardRound(!finished && answeredCount > 0, `${meta.label} round`)) return;
    load(token);
  };

  const Icon = meta.Icon;

  return (
    <div className="card game-card" style={{ '--game-accent': meta.accent, '--game-accent-soft': 'rgba(255,255,255,0.08)' } as React.CSSProperties}>
      <div className="game-header">
        <div>
          <h2 className="game-title game-title-row">
            <span className="game-title-icon"><Icon size={22} accent={meta.accent} /></span> {meta.label}
          </h2>
          <p className="game-desc">{meta.desc} Bonus game — no streak impact.</p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span className="streak-pill" style={{ cursor: 'default' }}>{score}/{answeredCount} so far</span>
          <button className="btn btn-ghost btn-sm" type="button" onClick={newRound}>
            <ResetIcon size={14} /> New Round
          </button>
        </div>
      </div>

      {errMsg && (
        <div role="alert" style={{ marginBottom: 12, padding: '8px 12px', borderRadius: 8, background: 'var(--red-soft)', border: '1px solid rgba(230,36,41,0.45)', color: '#ff8a8e', fontSize: 12 }}>
          {errMsg}
        </div>
      )}

      {loading ? (
        <div style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>Loading {meta.label}…</div>
      ) : finished ? (
        <div className={`result-banner ${score >= 3 ? 'win' : 'loss'}`}>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 34, fontWeight: 800 }}>{score} / {items.length}</div>
          <div style={{ fontSize: 14, color: 'var(--text-muted)', marginTop: 4 }}>
            {score === items.length ? 'Perfect round!' : score >= 3 ? 'Strong bonus run.' : 'The bonus round wins this time.'}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, textAlign: 'left', marginTop: 14 }}>
            {items.map((it) => {
              const a = answers[it.id];
              return (
                <div key={it.id} style={{ fontSize: 12, padding: '7px 10px', borderRadius: 8, background: 'rgba(0,0,0,0.28)', display: 'flex', gap: 8, alignItems: 'center' }}>
                  {a?.correct ? <CheckCircle2 size={15} color="#4ade80" style={{ flexShrink: 0 }} /> : <XCircle size={15} color="#ff6b70" style={{ flexShrink: 0 }} />}
                  <span>{a?.detail || it.prompt}</span>
                </div>
              );
            })}
          </div>
          <button className="btn btn-gold btn-sm" type="button" style={{ marginTop: 14 }} onClick={() => load(token)}>
            <ResetIcon size={14} /> Play Another Round
          </button>
        </div>
      ) : current ? (
        <div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 700, marginBottom: 10 }}>
            {index + 1} of {items.length}{current.sub ? ` • ${current.sub}` : ''}
          </div>
          {game === 'emoji' ? (
            <div className="emoji-plot" aria-label={`Emoji plot: ${current.prompt}`}>{current.prompt}</div>
          ) : game === 'whosaid' ? (
            <blockquote className="quote-block">“{current.prompt}”</blockquote>
          ) : (
            <h3 style={{ margin: '6px 0 4px', fontSize: 20, fontWeight: 700 }}>{current.prompt}</h3>
          )}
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
                {curAns.correct ? '✓ Correct' : `✕ Not quite — correct answer: ${current.options[curAns.correctIndex]}`}
              </div>
              {curAns.detail && <div style={{ fontSize: 13, marginTop: 2 }}>{curAns.detail}</div>}
              <button className="btn btn-primary btn-sm" type="button" style={{ marginTop: 10 }} onClick={advance}>
                {index + 1 < items.length ? 'Next →' : 'See Final Score'}
              </button>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
