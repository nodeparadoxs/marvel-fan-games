import React from 'react';
import { X, Flame, Award } from 'lucide-react';
import type { StreakEntry } from '../lib/types';

const LABELS: Array<[string, string]> = [
  ['overall', 'Overall Daily'],
  ['frame', '🎬 Frame Guess (Main)'],
  ['blur', '😶‍🌫️ Blurry Hero'],
  ['zoom', '🔍 Zoomed Hero'],
  ['trivia', '🧠 MCU Trivia (10)'],
  ['quote', '💬 Finish the Quote'],
  ['connections', '🧩 Assemble 4×4'],
  ['timeline', '⏳ Sacred Timeline'],
];

export function StreaksModal({ streaks, onClose }: { streaks: Record<string, StreakEntry>; onClose: () => void }) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 500 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <h2 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: 26, textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Flame size={22} color="#f5b731" /> Your Streaks
          </h2>
          <button className="btn btn-ghost btn-sm" onClick={onClose}><X size={16} /></button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {LABELS.map(([k, label]) => {
            const s = streaks[k] || { current: 0, best: 0, played: 0, won: 0, lastDate: null };
            return (
              <div key={k} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '9px 12px', borderRadius: 10, background: 'var(--surface-2)', border: '1px solid var(--border)' }}>
                <div style={{ fontWeight: 600, fontSize: 13 }}>{label}</div>
                <div style={{ display: 'flex', gap: 14, fontSize: 12 }}>
                  <span style={{ color: 'var(--gold)', fontWeight: 700 }}><Flame size={12} style={{ verticalAlign: -2 }} /> {s.current}</span>
                  <span style={{ color: 'var(--text-muted)' }}><Award size={12} style={{ verticalAlign: -2 }} /> Best {s.best}</span>
                  <span style={{ color: 'var(--text-dim)' }}>{s.won}/{s.played}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
