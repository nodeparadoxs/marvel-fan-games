import React, { useState, useEffect } from 'react';
import { Grid3X3, Shuffle, RefreshCw } from 'lucide-react';
import { api } from '../lib/api';
import type { ConnGroup } from '../lib/types';
import { loadDailyState, saveDailyState } from '../lib/storage';

interface ConnState {
  solvedGroups: ConnGroup[];
  mistakes: number;
  status: 'playing' | 'won' | 'lost';
  triedKeys: string[];
}

interface Props {
  mode: 'daily' | 'unlimited';
  dateStr: string;
  initialData: { id?: string; puzzleId?: string; title: string; tiles: string[]; maxMistakes: number };
  onComplete?: (res: { status: 'won' | 'lost'; mistakes: number; solved: number }) => void;
  onNewRound?: () => void;
}

export function ConnectionsGame({ mode, dateStr, initialData, onComplete, onNewRound }: Props) {
  const maxMistakes = initialData.maxMistakes || 4;
  const [state, setState] = useState<ConnState>(() => {
    if (mode === 'daily') return loadDailyState<ConnState>(dateStr, 'connections') || { solvedGroups: [], mistakes: 0, status: 'playing', triedKeys: [] };
    return { solvedGroups: [], mistakes: 0, status: 'playing', triedKeys: [] };
  });
  const [remaining, setRemaining] = useState<string[]>(initialData.tiles);
  const [selected, setSelected] = useState<string[]>([]);
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const saved = mode === 'daily' ? loadDailyState<ConnState>(dateStr, 'connections') : null;
    const init: ConnState = saved || { solvedGroups: [], mistakes: 0, status: 'playing', triedKeys: [] };
    setState(init);
    const solvedSet = new Set(init.solvedGroups.flatMap((g) => g.items));
    setRemaining(initialData.tiles.filter((t) => !solvedSet.has(t)));
    setSelected([]);
    setToast('');
  }, [mode, dateStr, initialData.id, initialData.puzzleId]);

  const toggle = (tile: string) => {
    if (state.status !== 'playing') return;
    setSelected((prev) => {
      if (prev.includes(tile)) return prev.filter((x) => x !== tile);
      if (prev.length >= 4) return prev;
      return [...prev, tile];
    });
  };

  const shuffleRemaining = () => {
    setRemaining((prev) => {
      const c = [...prev];
      for (let i = c.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [c[i], c[j]] = [c[j], c[i]];
      }
      return c;
    });
  };

  const submit = async () => {
    if (selected.length !== 4 || busy || state.status !== 'playing') return;
    const key = [...selected].sort().join('|');
    if (state.triedKeys.includes(key)) {
      setToast('Already guessed that exact group!');
      return;
    }
    setBusy(true);
    setToast('');
    try {
      const endpoint = mode === 'daily' ? '/api/daily/guess' : '/api/unlimited/guess';
      const payload = mode === 'daily'
        ? { game: 'connections', date: dateStr, items: selected, mistakes: state.mistakes, solvedTiers: state.solvedGroups.map((g) => g.tier) }
        : { game: 'connections', puzzleId: initialData.puzzleId, items: selected, mistakes: state.mistakes, solvedTiers: state.solvedGroups.map((g) => g.tier) };
      const res = await api<any>(endpoint, { method: 'POST', body: JSON.stringify(payload) });

      if (res.match && res.group) {
        const nextGroups = [...state.solvedGroups, res.group as ConnGroup];
        const nextStatus: ConnState['status'] = res.finished ? 'won' : 'playing';
        const next: ConnState = { ...state, solvedGroups: nextGroups, status: nextStatus, triedKeys: [...state.triedKeys, key] };
        setState(next);
        setRemaining((r) => r.filter((t) => !selected.includes(t)));
        setSelected([]);
        if (mode === 'daily') saveDailyState(dateStr, 'connections', next);
        if (nextStatus === 'won' && onComplete) onComplete({ status: 'won', mistakes: next.mistakes, solved: 4 });
      } else {
        const nextMistakes = state.mistakes + 1;
        const lost = Boolean(res.finished);
        const reveal: ConnGroup[] = lost && res.revealGroups ? res.revealGroups : state.solvedGroups;
        const next: ConnState = {
          solvedGroups: reveal,
          mistakes: nextMistakes,
          status: lost ? 'lost' : 'playing',
          triedKeys: [...state.triedKeys, key],
        };
        setState(next);
        if (lost) {
          setRemaining([]);
          setSelected([]);
        } else {
          setToast(res.oneAway ? '⚡ One away! 3 of 4 match a category.' : '✕ Not a matching group.');
        }
        if (mode === 'daily') saveDailyState(dateStr, 'connections', next);
        if (lost && onComplete) onComplete({ status: 'lost', mistakes: nextMistakes, solved: state.solvedGroups.length });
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
            <Grid3X3 size={22} color="#f5b731" /> Assemble 4×4
            <span className="tier-badge tier-medium" style={{ fontSize: 10 }}>Connections</span>
          </h2>
          <p className="game-desc">
            Group 16 Marvel tiles into 4 hidden categories (Yellow, Green, Blue, Purple). Theme hint: <strong>{initialData.title}</strong>
          </p>
        </div>
        {mode === 'unlimited' && (
          <button className="btn btn-ghost btn-sm" onClick={onNewRound}><RefreshCw size={14} /> New Grid</button>
        )}
      </div>

      {toast && (
        <div style={{ textAlign: 'center', padding: '7px 12px', borderRadius: 9, background: 'var(--gold-soft)', border: '1px solid rgba(245,183,49,0.4)', color: 'var(--gold)', fontSize: 12, fontWeight: 700, marginBottom: 8 }}>
          {toast}
        </div>
      )}

      {state.solvedGroups.map((g) => (
        <div key={g.tier} className={`conn-solved ${g.tier}`}>
          <div className="conn-solved-cat">{g.category}</div>
          <div className="conn-solved-items">{g.items.join(' • ')}</div>
        </div>
      ))}

      {remaining.length > 0 && (
        <div className="conn-grid">
          {remaining.map((tile) => (
            <button
              key={tile}
              type="button"
              className={`conn-tile ${selected.includes(tile) ? 'selected' : ''}`}
              onClick={() => toggle(tile)}
            >
              {tile}
            </button>
          ))}
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 12, color: 'var(--text-muted)', marginRight: 6 }}>
          Mistakes remaining:{' '}
          {Array.from({ length: maxMistakes }).map((_, i) => (
            <span key={i} style={{ display: 'inline-block', width: 10, height: 10, borderRadius: '50%', marginLeft: 4, background: i < maxMistakes - state.mistakes ? 'var(--gold)' : 'rgba(255,255,255,0.14)' }} />
          ))}
        </span>
      </div>

      {state.status === 'playing' && (
        <div style={{ display: 'flex', justifyContent: 'center', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
          <button className="btn btn-ghost btn-sm" type="button" onClick={shuffleRemaining}><Shuffle size={14} /> Shuffle</button>
          <button className="btn btn-ghost btn-sm" type="button" disabled={selected.length === 0} onClick={() => setSelected([])}>Deselect All</button>
          <button className="btn btn-primary btn-sm" type="button" disabled={selected.length !== 4 || busy} onClick={submit}>
            {busy ? 'Checking...' : `Submit (${selected.length}/4)`}
          </button>
        </div>
      )}

      {state.status !== 'playing' && (
        <div className={`result-banner ${state.status === 'won' ? 'win' : 'loss'}`}>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 800, textTransform: 'uppercase' }}>
            {state.status === 'won' ? `Assembled! (${state.mistakes} mistake${state.mistakes === 1 ? '' : 's'})` : 'Out of mistakes — Full board revealed!'}
          </div>
          {mode === 'unlimited' && (
            <button className="btn btn-gold btn-sm" style={{ marginTop: 12 }} onClick={onNewRound}>
              <RefreshCw size={14} /> Next Random 4×4
            </button>
          )}
        </div>
      )}
    </div>
  );
}
