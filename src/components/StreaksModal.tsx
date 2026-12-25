import React, { useState } from 'react';
import { X, Flame, Award, HelpCircle, BarChart3 } from 'lucide-react';
import type { StreakEntry } from '../lib/types';
import { loadGuessDist } from '../lib/storage';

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
  const [tab, setTab] = useState<'stats' | 'howto'>('stats');
  const dist = loadGuessDist();
  const overall = streaks.overall || { current: 0, best: 0, played: 0, won: 0, lastDate: null };
  const overallPct = overall.played > 0 ? Math.round((overall.won / overall.played) * 100) : 0;

  const frameBuckets = [1, 2, 3, 4, 5, 6, 7].map((n) => ({ label: String(n), count: dist[`frame:${n}`] || 0 }));
  const maxDist = Math.max(1, ...frameBuckets.map((b) => b.count), dist['frame:X'] || 0);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Stats and How to Play" style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h2 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: 26, textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Flame size={22} color="#f5b731" /> Stats &amp; Guide
          </h2>
          <button className="btn btn-ghost btn-sm" type="button" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>

        <div style={{ display: 'flex', gap: 6, marginBottom: 14 }}>
          <button type="button" className={`btn btn-sm ${tab === 'stats' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setTab('stats')}>
            <BarChart3 size={14} /> Streaks &amp; Stats
          </button>
          <button type="button" className={`btn btn-sm ${tab === 'howto' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setTab('howto')}>
            <HelpCircle size={14} /> How to Play
          </button>
        </div>

        {tab === 'stats' ? (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, marginBottom: 14 }}>
              <div className="stat-box"><div className="stat-val">{overall.played}</div><div className="stat-lbl">Played</div></div>
              <div className="stat-box"><div className="stat-val">{overallPct}%</div><div className="stat-lbl">Win %</div></div>
              <div className="stat-box"><div className="stat-val">{overall.current}</div><div className="stat-lbl">Streak</div></div>
              <div className="stat-box"><div className="stat-val">{overall.best}</div><div className="stat-lbl">Best</div></div>
            </div>

            <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-muted)', fontWeight: 700, marginBottom: 6 }}>
              Frame Guess Distribution
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 14 }}>
              {frameBuckets.map((b) => (
                <div key={b.label} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
                  <span style={{ width: 14, textAlign: 'right', color: 'var(--text-muted)', fontWeight: 700 }}>{b.label}</span>
                  <div style={{ flex: 1, background: 'rgba(255,255,255,0.06)', borderRadius: 4, overflow: 'hidden' }}>
                    <div style={{ width: `${Math.max(b.count > 0 ? 10 : 0, (b.count / maxDist) * 100)}%`, background: b.count > 0 ? 'var(--gold)' : 'transparent', color: '#0b0d14', fontWeight: 800, fontSize: 11, padding: b.count > 0 ? '2px 6px' : '2px 0', minHeight: 18 }}>
                      {b.count > 0 ? b.count : ''}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {LABELS.map(([k, label]) => {
                const s = streaks[k] || { current: 0, best: 0, played: 0, won: 0, lastDate: null };
                const pct = s.played > 0 ? Math.round((s.won / s.played) * 100) : 0;
                return (
                  <div key={k} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 11px', borderRadius: 10, background: 'var(--surface-2)', border: '1px solid var(--border)' }}>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>{label}</div>
                    <div style={{ display: 'flex', gap: 12, fontSize: 12 }}>
                      <span style={{ color: 'var(--gold)', fontWeight: 700 }}><Flame size={12} style={{ verticalAlign: -2 }} /> {s.current}</span>
                      <span style={{ color: 'var(--text-muted)' }}><Award size={12} style={{ verticalAlign: -2 }} /> Best {s.best}</span>
                      <span style={{ color: 'var(--text-dim)' }}>{s.won}/{s.played} ({pct}%)</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          <div style={{ fontSize: 13, lineHeight: 1.55, color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <p style={{ margin: 0 }}><strong style={{ color: 'var(--text)' }}>🎬 Frame Guess:</strong> Identify the Marvel movie or series from an obscure frame. Wrong guesses give hotter/colder clues for <strong>Year</strong>, <strong>Phase</strong>, and <strong>Film vs. Series</strong>. A text hint unlocks after <strong>3 wrong guesses</strong>, and <strong>Frame 2</strong> unlocks after <strong>5 wrong guesses</strong>.</p>
            <p style={{ margin: 0 }}><strong style={{ color: 'var(--text)' }}>😶‍🌫️ Blurry Hero:</strong> Unlimited guesses — each miss sharpens the portrait and shows whether the guessed hero shares a team/affiliation. A clue unlocks after 3 wrong guesses. <strong>🔍 Zoomed Hero:</strong> Each miss zooms out and shows team closeness, with 6 guesses.</p>
            <p style={{ margin: 0 }}><strong style={{ color: 'var(--text)' }}>🧠 Trivia &amp; 💬 Quotes:</strong> 10 tiered trivia questions (score 6+ to win) and 5 finish-the-quote prompts (score 3+ to win).</p>
            <p style={{ margin: 0 }}><strong style={{ color: 'var(--text)' }}>🧩 Assemble 4×4:</strong> Group 16 tiles into 4 hidden Marvel categories with up to 4 mistakes.</p>
            <p style={{ margin: 0 }}><strong style={{ color: 'var(--text)' }}>⏳ Sacred Timeline:</strong> Sort 5 events earliest → latest. Each puzzle is badged <strong>In-Universe Chronology</strong> or <strong>Release Order</strong>.</p>
            <p style={{ margin: 0 }}><strong style={{ color: 'var(--gold)' }}>🔥 Streaks:</strong> Win at least one daily game each day to keep your Overall streak alive. Losses do not increment your streak, and missing a day resets the active streak to 0. Practice freely anytime in <strong>Unlimited</strong>.</p>
          </div>
        )}
      </div>
    </div>
  );
}
