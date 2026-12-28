import React, { useState, useEffect } from 'react';
import { ArrowUp, ArrowDown } from 'lucide-react';
import { TimelineIcon, LockIcon, ResetIcon, CheckBadgeIcon, CopyIcon, type GameMeta } from '../components/Icons';
import { NextGameButton } from '../components/GameFlow';
import { api } from '../lib/api';
import { loadDailyState, saveDailyState, buildGameShareText, confirmDiscardRound, loadUnlimitedState, saveUnlimitedState } from '../lib/storage';

interface EventItem { id: string; label: string; }
interface OrderedReveal { label: string; year: string; note: string; }

interface TimelineState {
  order: EventItem[];
  lockedPos: boolean[];
  attempts: number;
  status: 'playing' | 'won' | 'lost';
  reveal?: OrderedReveal[];
  stateToken?: string;
}

interface Props {
  mode: 'daily' | 'unlimited';
  dateStr: string;
  dayNumber?: number;
  initialData: { id?: string; puzzleId?: string; stateToken?: string; title: string; orderMode?: 'chronological' | 'release'; events: EventItem[]; maxAttempts: number };
  restoredState?: TimelineState | null;
  onComplete?: (res: { status: 'won' | 'lost'; attempts: number; locked: number }, state: TimelineState) => void;
  onNewRound?: () => void;
  onNextGame?: () => void;
  nextGame?: GameMeta | null;
  allDone?: boolean;
  onBragFull?: () => void;
}

export function TimelineGame({ mode, dateStr, dayNumber = 1, initialData, restoredState, onComplete, onNewRound, onNextGame, nextGame, allDone, onBragFull }: Props) {
  const maxAttempts = initialData.maxAttempts || 4;
  const orderMode = initialData.orderMode === 'release' ? 'release' : 'chronological';
  const roundKey = initialData.stateToken || initialData.puzzleId || '';

  const freshState = (): TimelineState => ({
    order: initialData.events,
    lockedPos: initialData.events.map(() => false),
    attempts: 0,
    status: 'playing',
    stateToken: initialData.stateToken || initialData.puzzleId,
  });

  const getInitial = (): TimelineState => {
    if (mode === 'daily') {
      const local = loadDailyState<TimelineState>(dateStr, 'timeline');
      if (local && Array.isArray(local.order) && local.order.every((e) => typeof e?.id === 'string') && (local.stateToken || local.status !== 'playing' || local.attempts === 0)) {
        return { ...local, stateToken: local.stateToken || initialData.stateToken };
      }
      if (restoredState && Array.isArray(restoredState.order) && restoredState.order.every((e) => typeof e?.id === 'string') && (restoredState.stateToken || restoredState.status !== 'playing')) {
        return { ...restoredState, stateToken: restoredState.stateToken || initialData.stateToken };
      }
      return freshState();
    }
    const saved = loadUnlimitedState<TimelineState>('timeline', roundKey);
    return saved && Array.isArray(saved.order) && saved.order.length === initialData.events.length ? saved : freshState();
  };

  const [state, setState] = useState<TimelineState>(getInitial);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [errMsg, setErrMsg] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setState(getInitial());
    setSelectedIdx(null);
    setErrMsg('');
    setCopied(false);
  }, [mode, dateStr, initialData.id, initialData.puzzleId, restoredState?.status]);

  useEffect(() => { if (mode === 'unlimited') saveUnlimitedState('timeline', roundKey, state); }, [mode, roundKey, state]);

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
    setErrMsg('');
    setSelectedIdx(null);
    try {
      const attempt = state.attempts + 1;
      const endpoint = mode === 'daily' ? '/api/daily/guess' : '/api/unlimited/guess';
      const payload = mode === 'daily'
        ? { game: 'timeline', date: dateStr, order: state.order.map((e) => e.id), stateToken: state.stateToken }
        : { game: 'timeline', puzzleId: state.stateToken, stateToken: state.stateToken, order: state.order.map((e) => e.id) };
      const res = await api<any>(endpoint, { method: 'POST', body: JSON.stringify(payload) });

      const nextStatus: TimelineState['status'] = res.won ? 'won' : res.finished ? 'lost' : 'playing';
      const next: TimelineState = {
        ...state,
        lockedPos: res.positions,
        attempts: attempt,
        status: nextStatus,
        reveal: res.orderedEvents || state.reveal,
        stateToken: res.stateToken || state.stateToken,
      };
      setState(next);
      if (mode === 'daily') saveDailyState(dateStr, 'timeline', next);
      if (nextStatus !== 'playing' && onComplete) {
        onComplete({ status: nextStatus, attempts: attempt, locked: res.exactCount }, next);
      }
    } catch (e: any) {
      setErrMsg(e.message || 'Could not check timeline order. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const lockedCount = state.lockedPos.filter(Boolean).length;

  const copyShare = async () => {
    const text = buildGameShareText('timeline', dayNumber, dateStr, { status: state.status, attempts: state.attempts, locked: lockedCount });
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  return (
    <div className="card game-card" style={{ '--game-accent': '#fb923c', '--game-accent-soft': 'rgba(251, 146, 60, 0.16)' } as React.CSSProperties}>
      <div className="game-header">
        <div>
          <h2 className="game-title game-title-row" style={{ flexWrap: 'wrap' }}>
            <span className="game-title-icon"><TimelineIcon size={22} accent="#fb923c" /></span> Sacred Timeline
            <span className={`tier-badge ${orderMode === 'release' ? 'tier-medium' : 'tier-deep'}`} style={{ fontSize: 10 }}>
              {orderMode === 'release' ? 'Release Order' : 'In-Universe Chronology'}
            </span>
          </h2>
          <p className="game-desc">
            Sort these 5 events <strong>earliest → latest</strong> by{' '}
            <strong>{orderMode === 'release' ? 'real-world release date' : 'in-universe timeline chronology'}</strong>{' '}
            ({initialData.title}). Select two rows to swap or use arrows!
          </p>
        </div>
        {mode === 'unlimited' && (
          <button className="btn btn-ghost btn-sm" type="button" onClick={() => { if (confirmDiscardRound(state.status === 'playing' && state.attempts > 0, 'Timeline')) onNewRound?.(); }}><ResetIcon size={14} /> New Timeline</button>
        )}
      </div>

      {errMsg && (
        <div role="alert" style={{ maxWidth: 560, margin: '0 auto 10px', padding: '8px 12px', borderRadius: 8, background: 'var(--red-soft)', border: '1px solid rgba(230,36,41,0.45)', color: '#ff8a8e', fontSize: 12, textAlign: 'center' }}>
          {errMsg}
        </div>
      )}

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
                  key={ev.id}
                  className={`timeline-row ${isLocked ? 'locked' : ''} ${isSelected ? 'selected' : ''} ${wrongAfterTry && !isSelected ? 'wrong-flash' : ''}`}
                >
                  <button
                    type="button"
                    className="timeline-row-btn"
                    disabled={isLocked}
                    aria-pressed={isSelected}
                    aria-label={`Position ${pos + 1}: ${ev.label}${isLocked ? ' (locked in correct spot)' : isSelected ? ' (selected to swap)' : ''}`}
                    onClick={() => handleTapRow(pos)}
                  >
                    <span className="timeline-pos">{isLocked ? <LockIcon size={13} /> : pos + 1}</span>
                    <span style={{ flex: 1, fontSize: 14, fontWeight: 600, textAlign: 'left' }}>{ev.label}</span>
                  </button>
                  {!isLocked && (
                    <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                      <button className="btn btn-ghost btn-sm" style={{ padding: '4px 6px' }} type="button" onClick={() => moveDir(pos, -1)} aria-label={`Move ${ev.label} earlier`}>
                        <ArrowUp size={13} />
                      </button>
                      <button className="btn btn-ghost btn-sm" style={{ padding: '4px 6px' }} type="button" onClick={() => moveDir(pos, 1)} aria-label={`Move ${ev.label} later`}>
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
              <CheckBadgeIcon size={15} /> {busy ? 'Checking…' : `Lock & Check — attempt ${state.attempts + 1} of ${maxAttempts}`}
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
                <ResetIcon size={14} /> Next Random Timeline
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
