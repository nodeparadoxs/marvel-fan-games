import React, { useState, useEffect } from 'react';
import { Clock, ArrowUp, ArrowDown, Lock, RefreshCw, Check } from 'lucide-react';
import { api } from '../lib/api';
import { loadDailyState, saveDailyState } from '../lib/storage';

interface EventItem { idx: number; label: string; }
interface OrderedReveal { label: string; year: string; note: string; }

interface TimelineState {
  order: EventItem[];
  lockedPos: boolean[];
  attempts: number;
  status: 'playing' | 'won' | 'lost';
  reveal?: OrderedReveal[];
}

interface Props {
  mode: 'daily' | 'unlimited';
  dateStr: string;
  initialData: { id?: string; puzzleId?: string; title: string; events: EventItem[]; maxAttempts: number };
  onComplete?: (res: { status: 'won' | 'lost'; attempts: number; locked: number }) => void;
  onNewRound?: () => void;
}

export function TimelineGame({ mode, dateStr, initialData, onComplete, onNewRound }: Props) {
  const maxAttempts = initialData.maxAttempts || 4;
  const freshState = (): TimelineState => ({
    order: initialData.events,
    lockedPos: initialData.events.map(() => false),
    attempts: 0,
    status: 'playing',
  });

  const [state, setState] = useState<TimelineState>(() => {
    if (mode === 'daily') return loadDailyState<TimelineState>(dateStr, 'timeline') || freshState();
    return freshState();
  });
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (mode === 'daily') setState(loadDailyState<TimelineState>(dateStr, 'timeline') || freshState());
    else setState(freshState());
    setSelectedIdx(null);
  }, [mode, dateStr, initialData.id, initialData.puzzleId]);

  const swap = (a: number, b: number) => {
    if (state.status !== 'playing' || state.lockedPos[a] || state.lockedPos[b]) return;
    setState((prev) => {
      const nextOrder = [...prev.order];
      [nextOrder[a], nextOrder[b]] = [nextOrder[b], nextOrder[a]];
      return { ...prev, order: nextOrder };
    });
  };

  const handleTapRow = (pos: number) => {
    if (state.status !== 'playing' || state.lockedPos[pos]) return;
    if (selectedIdx === null) setSelectedIdx(pos);
    else if (selectedIdx === pos) setSelectedIdx(null);
    else {
      swap(selectedIdx, pos);
      setSelectedIdx(null);
    }
  };

  const moveDir = (pos: number, dir: -1 | 1) => {
    let target = pos + dir;
    while (target >= 0 && target < state.order.length && state.lockedPos[target]) target += dir;
    if (target >= 0 && target < state.order.length) swap(pos, target);
  };

  const checkOrder = async () => {
    if (busy || state.status !== 'playing') return;
    setBusy(true);
    setSelectedIdx(null);
    try {
      const attempt = state.attempts + 1;
      const endpoint = mode === 'daily' ? '/api/daily/guess' : '/api/unlimited/guess';
      const payload = mode === 'daily'
        ? { game: 'timeline', date: dateStr, order: state.order.map((e) => e.idx), attempt }
        : { game: 'timeline', puzzleId: initialData.puzzleId, order: state.order.map((e) => e.idx), attempt };
      const res = await api<any>(endpoint, { method: 'POST', body: JSON.stringify(payload) });

      const nextStatus: TimelineState['status'] = res.won ? 'won' : res.finished ? 'lost' : 'playing';
      const next: TimelineState = {
        ...state,
        lockedPos: res.positions,
        attempts: attempt,
        status: nextStatus,
        reveal: res.orderedEvents || state.reveal,
      };
      setState(next);
      if (mode === 'daily') saveDailyState(dateStr, 'timeline', next);
      if (nextStatus !== 'playing' && onComplete) {
        onComplete({ status: nextStatus, attempts: attempt, locked: res.exactCount });
      }
    } finally {
      setBusy(false);
    }
  };

  const lockedCount = state.lockedPos.filter(Boolean).length;

  return (
    <div className="card game-card">
      <div className="game-header">
        <div>
          <h2 className="game-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Clock size={22} color="#3b82f6" /> Sacred Timeline
            <span className="tier-badge tier-deep" style={{ fontSize: 10 }}>Order</span>
          </h2>
          <p className="game-desc">
            Put these 5 events in <strong>earliest → latest</strong> chronological order ({initialData.title}). Tap two cards to swap or use arrows!
          </p>
        </div>
        {mode === 'unlimited' && (
          <button className="btn btn-ghost btn-sm" onClick={onNewRound}><RefreshCw size={14} /> New Timeline</button>
        )}
      </div>

      {state.status === 'playing' ? (
        <>
          <div style={{ textAlign: 'center', fontSize: 11, color: 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: '0.1em' }}>
            ▲ Earliest First
          </div>
          <div className="timeline-list">
            {state.order.map((ev, pos) => {
              const isLocked = state.lockedPos[pos];
              const isSelected = selectedIdx === pos;
              const wrongAfterTry = state.attempts > 0 && !isLocked;
              return (
                <div
                  key={ev.idx}
                  className={`timeline-row ${isLocked ? 'locked' : ''} ${isSelected ? 'selected' : ''} ${wrongAfterTry && !isSelected ? 'wrong-flash' : ''}`}
                  onClick={() => handleTapRow(pos)}
                  style={{ cursor: isLocked ? 'default' : 'pointer' }}
                >
                  <div className="timeline-pos">{isLocked ? <Lock size={13} /> : pos + 1}</div>
                  <div style={{ flex: 1, fontSize: 14, fontWeight: 600 }}>{ev.label}</div>
                  {!isLocked && (
                    <div style={{ display: 'flex', gap: 4 }} onClick={(e) => e.stopPropagation()}>
                      <button className="btn btn-ghost btn-sm" style={{ padding: '4px 6px' }} type="button" onClick={() => moveDir(pos, -1)} aria-label="Move up">
                        <ArrowUp size={13} />
                      </button>
                      <button className="btn btn-ghost btn-sm" style={{ padding: '4px 6px' }} type="button" onClick={() => moveDir(pos, 1)} aria-label="Move down">
                        <ArrowDown size={13} />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div style={{ textAlign: 'center', fontSize: 11, color: 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 12 }}>
            ▼ Latest Last
          </div>

          <div style={{ textAlign: 'center' }}>
            <button className="btn btn-primary" type="button" disabled={busy} onClick={checkOrder}>
              <Check size={15} /> {busy ? 'Checking...' : `Lock & Check Timeline (${state.attempts + 1}/${maxAttempts})`}
            </button>
            {state.attempts > 0 && (
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 8 }}>
                {lockedCount}/5 locked in correct position! Keep swapping the red ones.
              </div>
            )}
          </div>
        </>
      ) : (
        <div className={`result-banner ${state.status === 'won' ? 'win' : 'loss'}`}>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 28, fontWeight: 800, textTransform: 'uppercase' }}>
            {state.status === 'won' ? `Timeline Restored in ${state.attempts}/${maxAttempts}!` : 'Timeline Pruned — Correct Order:'}
          </div>
          <div className="timeline-list" style={{ textAlign: 'left', marginTop: 12 }}>
            {(state.reveal || []).map((ev, i) => (
              <div key={i} className="timeline-row locked">
                <div className="timeline-pos">{i + 1}</div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 14, fontWeight: 700 }}>{ev.label}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{ev.note}</div>
                </div>
                <span className="tier-badge tier-medium" style={{ fontSize: 11 }}>{ev.year}</span>
              </div>
            ))}
          </div>
          {mode === 'unlimited' && (
            <button className="btn btn-gold btn-sm" style={{ marginTop: 10 }} onClick={onNewRound}>
              <RefreshCw size={14} /> Next Random Timeline
            </button>
          )}
        </div>
      )}
    </div>
  );
}
