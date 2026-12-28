import React, { useState } from 'react';
import { X, Award } from 'lucide-react';
import {
  GAME_META_MAP,
  StreakFlameIcon,
  StatsChartIcon,
  HelpIcon,
  TrophyIcon,
} from './Icons';
import type { GameKey, StreakEntry } from '../lib/types';
import { loadGuessDist } from '../lib/storage';

const ROW_KEYS: Array<{ key: 'overall' | GameKey; label: string }> = [
  { key: 'overall', label: 'Overall Gauntlet (4+ of 7)' },
  { key: 'frame', label: 'Frame Guess' },
  { key: 'blur', label: 'Blurry Hero' },
  { key: 'boxoffice', label: 'Box Office Duel' },
  { key: 'trivia', label: 'MCU Trivia (10)' },
  { key: 'quote', label: 'Finish the Quote' },
  { key: 'connections', label: 'Assemble 4×4' },
  { key: 'timeline', label: 'Sacred Timeline' },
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
      <div className="modal" role="dialog" aria-modal="true" aria-label="Stats and How to Play" style={{ maxWidth: 520, maxHeight: '90vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h2 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: 26, textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: 8 }}>
            <StreakFlameIcon size={22} style={{ color: '#f5b731' }} /> Stats &amp; Guide
          </h2>
          <button className="btn btn-ghost btn-sm" type="button" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>

        <div style={{ display: 'flex', gap: 6, marginBottom: 14 }}>
          <button type="button" className={`btn btn-sm ${tab === 'stats' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setTab('stats')}>
            <StatsChartIcon size={14} /> Streaks &amp; Stats
          </button>
          <button type="button" className={`btn btn-sm ${tab === 'howto' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setTab('howto')}>
            <HelpIcon size={14} /> How to Play
          </button>
        </div>

        {tab === 'stats' ? (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, marginBottom: 14 }}>
              <div className="stat-box"><div className="stat-val">{overall.played}</div><div className="stat-lbl">Gauntlet days played</div></div>
              <div className="stat-box"><div className="stat-val">{overallPct}%</div><div className="stat-lbl">Gauntlet win %</div></div>
              <div className="stat-box"><div className="stat-val">{overall.current}</div><div className="stat-lbl">Day streak</div></div>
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
                    <div style={{ width: `${Math.max(b.count > 0 ? 10 : 0, (b.count / maxDist) * 100)}%`, background: b.count > 0 ? 'linear-gradient(90deg, #e62429, #f5b731)' : 'transparent', color: '#0b0d14', fontWeight: 800, fontSize: 11, padding: b.count > 0 ? '2px 6px' : '2px 0', minHeight: 18 }}>
                      {b.count > 0 ? b.count : ''}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <p style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5, margin: '0 0 12px' }}>
              <strong style={{ color: 'var(--text)' }}>Overall Gauntlet:</strong> a day counts as played once all 7 games are
              finished, and won when you win at least 4 of 7. Your day streak counts consecutive Gauntlet-win days.
              Per-game rows show current streak, best streak, and wins / days played. Archive days never change streaks.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {ROW_KEYS.map(({ key, label }) => {
                const s = streaks[key] || { current: 0, best: 0, played: 0, won: 0, lastDate: null };
                const pct = s.played > 0 ? Math.round((s.won / s.played) * 100) : 0;
                const meta = key === 'overall' ? null : GAME_META_MAP[key];
                const RowIcon = meta ? meta.Icon : TrophyIcon;
                return (
                  <div key={key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 11px', borderRadius: 10, background: 'var(--surface-2)', border: '1px solid var(--border)' }}>
                    <div style={{ fontWeight: 600, fontSize: 13, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <RowIcon size={16} accent={meta?.accent || '#f5b731'} style={{ color: meta?.accent || '#f5b731', flexShrink: 0 }} />
                      <span>{label}</span>
                    </div>
                    <div style={{ display: 'flex', gap: 10, fontSize: 12 }}>
                      <span style={{ color: 'var(--gold)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                        <StreakFlameIcon size={12} /> {s.current}
                      </span>
                      <span style={{ color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                        <Award size={12} /> {s.best}
                      </span>
                      <span style={{ color: 'var(--text-dim)' }} title="Wins / days played">{s.won}/{s.played} days ({pct}%)</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          <div style={{ fontSize: 13, lineHeight: 1.55, color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', gap: 10 }}>
            {([
              ['frame', 'Frame Guess:', 'Identify the Marvel movie or series from an obscure scene frame (locations/props, not the hero). Wrong guesses give hotter/colder clues for Year, Phase, and Film vs. Series. A hint unlocks after 3 wrong guesses; Frame 2, a side-crop clue, unlocks after 5.'],
              ['blur', 'Blurry Hero:', 'Unlimited guesses (par 6) — the first blur is readable, the team clue is up front, each miss sharpens the portrait, a hint unlocks after 2 wrong guesses, and give-up unlocks after 6 misses.'],
              ['boxoffice', 'Box Office Duel:', '5 head-to-head films — tap the one that earned more worldwide. Grosses reveal after each pick; win 3+ duels to win the game.'],
              ['trivia', 'MCU Trivia:', '10 tiered questions daily (3 Easy, 3 Medium, 3 Hard, 1 Deep Knowledge). Score 6+ to win.'],
              ['quote', 'Finish the Quote:', '5 iconic movie & show quotes daily. Score 3+ to win.'],
              ['connections', 'Assemble 4×4:', 'Group 16 tiles into 4 hidden Marvel categories with up to 4 mistakes.'],
              ['timeline', 'Sacred Timeline:', 'Sort 5 events earliest → latest. Each puzzle is badged In-Universe Chronology or Release Order.'],
            ] as Array<[GameKey, string, string]>).map(([k, title, desc]) => {
              const meta = GAME_META_MAP[k];
              const Icon = meta.Icon;
              return (
                <div key={k} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '8px 10px', borderRadius: 10, background: 'var(--surface-2)', border: '1px solid var(--border)' }}>
                  <span style={{ width: 28, height: 28, borderRadius: 8, background: meta.accentSoft, display: 'grid', placeItems: 'center', flexShrink: 0, marginTop: 1 }}>
                    <Icon size={16} accent={meta.accent} />
                  </span>
                  <p style={{ margin: 0 }}>
                    <strong style={{ color: 'var(--text)' }}>{title}</strong> {desc}
                  </p>
                </div>
              );
            })}
            <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '8px 10px', borderRadius: 10, background: 'var(--gold-soft)', border: '1px solid rgba(245,183,49,0.28)' }}>
              <StreakFlameIcon size={18} style={{ color: 'var(--gold)', flexShrink: 0, marginTop: 2 }} />
              <p style={{ margin: 0, color: 'var(--text)' }}>
                <strong style={{ color: 'var(--gold)' }}>Streaks:</strong> Finish all 7 Daily games and win at least 4 to win the Gauntlet day and extend your overall day streak. Per-game streaks count consecutive days winning that game. Missing a day resets active streaks. <strong>Unlimited</strong> and <strong>Bonus</strong> never affect streaks.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
