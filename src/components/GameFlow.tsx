import React, { useEffect, useRef } from 'react';
import type { GameKey, DailyResultsSummary } from '../lib/types';
import {
  GAME_META,
  type GameMeta,
  CheckBadgeIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ArrowRightIcon,
  TrophyIcon,
  BragChatIcon,
  SparklesIcon,
  StreakFlameIcon,
} from './Icons';

export interface GameBadgeState {
  text: string;
  status: 'unplayed' | 'progress' | 'won' | 'lost';
}

interface GameStepperProps {
  route: 'daily' | 'unlimited';
  activeGame: GameKey;
  completedCount: number;
  inProgressKeys: Set<GameKey>;
  badgeForGame: (k: GameKey) => GameBadgeState;
  onSelect: (k: GameKey) => void;
}

/** Sleek horizontal icon-driven Gauntlet progress rail */
export function GameStepper({
  route,
  activeGame,
  completedCount,
  inProgressKeys,
  badgeForGame,
  onSelect,
}: GameStepperProps) {
  const railRef = useRef<HTMLDivElement>(null);
  const pillRefs = useRef<Partial<Record<GameKey, HTMLButtonElement | null>>>({});

  // Smoothly scroll the active game pill into view inside the rail (horizontal only)
  useEffect(() => {
    const rail = railRef.current;
    const pill = pillRefs.current[activeGame];
    if (!rail || !pill) return;
    if (rail.scrollWidth <= rail.clientWidth + 4) return;
    const targetLeft = pill.offsetLeft - rail.clientWidth / 2 + pill.clientWidth / 2;
    rail.scrollTo({
      left: Math.max(0, targetLeft),
      behavior: 'smooth',
    });
  }, [activeGame]);

  const pct = Math.round((completedCount / GAME_META.length) * 100);
  const allDone = completedCount === GAME_META.length;

  return (
    <section className="gauntlet-rail-wrap" aria-label="Game selector">
      {route === 'daily' && (
        <div className="gauntlet-progress-head">
          <div className="gauntlet-progress-label">
            <span className="gauntlet-progress-title">
              {allDone ? (
                <>
                  <SparklesIcon size={14} style={{ color: '#4ade80' }} /> Gauntlet Complete
                </>
              ) : (
                <>Gauntlet Progress</>
              )}
            </span>
            <span className={`gauntlet-progress-count ${allDone ? 'done' : ''}`}>
              {completedCount} / {GAME_META.length} Complete
            </span>
          </div>
          <div className="gauntlet-progress-track" role="progressbar" aria-valuenow={completedCount} aria-valuemin={0} aria-valuemax={GAME_META.length} aria-label="Daily Gauntlet progress">
            <div
              className={`gauntlet-progress-fill ${allDone ? 'done' : ''}`}
              style={{ width: `${Math.max(allDone ? 100 : pct, completedCount > 0 ? 8 : 0)}%` }}
            />
          </div>
        </div>
      )}

      <div
        className="game-strip"
        role="tablist"
        aria-label={route === 'daily' ? 'Daily Gauntlet games' : 'Unlimited games'}
        ref={railRef}
        onKeyDown={(e) => {
          const idx = GAME_META.findIndex((g) => g.key === activeGame);
          let nextIdx: number | null = null;
          if (e.key === 'ArrowRight') nextIdx = (idx + 1) % GAME_META.length;
          else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + GAME_META.length) % GAME_META.length;
          else if (e.key === 'Home') nextIdx = 0;
          else if (e.key === 'End') nextIdx = GAME_META.length - 1;
          if (nextIdx === null) return;
          e.preventDefault();
          const next = GAME_META[nextIdx];
          onSelect(next.key);
          requestAnimationFrame(() => pillRefs.current[next.key]?.focus());
        }}
      >
        {GAME_META.map((meta) => {
          const { key, label, shortLabel, accent, accentSoft, Icon } = meta;
          const badge = badgeForGame(key);
          const isActive = activeGame === key;
          const isInProgress = badge.status === 'unplayed' && inProgressKeys.has(key);
          const effectiveStatus = isInProgress ? 'progress' : badge.status;

          return (
            <button
              key={key}
              ref={(el) => { pillRefs.current[key] = el; }}
              type="button"
              role="tab"
              id={`game-tab-${key}`}
              aria-selected={isActive}
              aria-controls="game-panel"
              tabIndex={isActive ? 0 : -1}
              aria-label={`${label}${route === 'daily' && effectiveStatus === 'won' ? ' (completed)' : route === 'daily' && effectiveStatus === 'lost' ? ' (finished)' : route === 'daily' && isInProgress ? ' (in progress)' : route === 'unlimited' ? ' (unlimited)' : ''}`}
              className={`game-pill ${isActive ? 'active' : ''} status-${effectiveStatus}`}
              style={{ '--pill-accent': accent, '--pill-accent-soft': accentSoft } as React.CSSProperties}
              onClick={() => onSelect(key)}
            >
              {route === 'daily' && effectiveStatus === 'won' && (
                <span className="pill-badge-corner won" aria-hidden="true">
                  <CheckBadgeIcon size={13} />
                </span>
              )}
              {route === 'daily' && effectiveStatus === 'progress' && (
                <span className="pill-dot-corner progress" aria-hidden="true" />
              )}
              {route === 'daily' && effectiveStatus === 'lost' && (
                <span className="pill-dot-corner lost" aria-hidden="true" />
              )}

              <span className="game-pill-icon">
                <Icon size={20} accent={isActive || effectiveStatus === 'won' ? accent : 'currentColor'} />
              </span>
              <span className="game-pill-label game-pill-label-full">{label}</span>
              <span className="game-pill-label game-pill-label-short">{shortLabel}</span>

              {route === 'daily' ? (
                <span className={`game-pill-status ${effectiveStatus}`}>
                  {effectiveStatus === 'progress' ? 'In Play' : badge.text}
                </span>
              ) : (
                <span className="game-pill-status">{badge.text}</span>
              )}
            </button>
          );
        })}
      </div>
      <div className="game-strip-dots" aria-hidden="true">
        {GAME_META.map((meta) => (
          <span key={meta.key} className={`game-strip-dot ${meta.key === activeGame ? 'active' : ''}`} />
        ))}
      </div>
      <div className="game-strip-hint" aria-hidden="true">Swipe for more games →</div>
    </section>
  );
}

/** Shared Next Up button used inside every game's result banner */
export function NextGameButton({
  nextGame,
  onClick,
  allDone,
  onBragFull,
}: {
  nextGame?: GameMeta | null;
  onClick?: () => void;
  allDone?: boolean;
  onBragFull?: () => void;
}) {
  if (allDone && onBragFull) {
    return (
      <button className="btn btn-gold btn-next-up" type="button" onClick={onBragFull}>
        <TrophyIcon size={15} /> Brag Full Score in Chat <ArrowRightIcon size={15} />
      </button>
    );
  }
  if (!nextGame || !onClick) return null;
  const Icon = nextGame.Icon;
  return (
    <button
      className="btn btn-gold btn-next-up"
      type="button"
      onClick={onClick}
      style={{ '--next-accent': nextGame.accent } as React.CSSProperties}
    >
      <Icon size={16} accent="#141007" />
      <span>Next unfinished: {nextGame.label}</span>
      <ArrowRightIcon size={15} />
    </button>
  );
}

/** Prev / Next game navigation bar right beneath the active game card */
export function PrevNextBar({
  activeGame,
  route,
  onSelect,
}: {
  activeGame: GameKey;
  route: 'daily' | 'unlimited';
  onSelect: (k: GameKey) => void;
}) {
  const idx = GAME_META.findIndex((g) => g.key === activeGame);
  const prev = GAME_META[(idx - 1 + GAME_META.length) % GAME_META.length];
  const next = GAME_META[(idx + 1) % GAME_META.length];
  const PrevIcon = prev.Icon;
  const NextIcon = next.Icon;

  return (
    <nav className="prev-next-bar" aria-label="Previous and next game">
      <button
        type="button"
        className="prev-next-btn prev"
        style={{ '--pn-accent': prev.accent } as React.CSSProperties}
        onClick={() => onSelect(prev.key)}
      >
        <ChevronLeftIcon size={16} />
        <span className="pn-icon">
          <PrevIcon size={18} accent={prev.accent} />
        </span>
        <span className="pn-text">
          <span className="pn-eyebrow">Prev tab</span>
          <span className="pn-name">{prev.shortLabel}</span>
        </span>
      </button>

      <div className="prev-next-center" aria-hidden="true">
        <span className="pn-counter">{idx + 1} / {GAME_META.length}</span>
        <span className="pn-mode">{route === 'daily' ? 'Daily Gauntlet' : 'Unlimited'}</span>
      </div>

      <button
        type="button"
        className="prev-next-btn next"
        style={{ '--pn-accent': next.accent } as React.CSSProperties}
        onClick={() => onSelect(next.key)}
      >
        <span className="pn-text" style={{ textAlign: 'right' }}>
          <span className="pn-eyebrow">Next tab</span>
          <span className="pn-name">{next.shortLabel}</span>
        </span>
        <span className="pn-icon">
          <NextIcon size={18} accent={next.accent} />
        </span>
        <ChevronRightIcon size={16} />
      </button>
    </nav>
  );
}

/** Celebratory banner shown when all 7 daily games are completed */
export function GauntletCompleteBanner({
  dayNumber,
  summary,
  overallStreak,
  onBragFull,
}: {
  dayNumber: number;
  summary: DailyResultsSummary;
  overallStreak: number;
  onBragFull: () => void;
}) {
  const wins = GAME_META.filter((g) => summary[g.key]?.status === 'won').length;

  const chipText = (key: GameKey): string => {
    const s = summary[key];
    if (!s) return '—';
    if (key === 'boxoffice') {
      const r = s as { score: number; max: number };
      return `${r.score}/${r.max}`;
    }
    if (key === 'blur') {
      const r = s as { status: 'won' | 'lost'; guesses: number; max: number };
      return r.status === 'won' ? `${r.guesses} tries` : 'gave up';
    }
    if (key === 'frame') {
      const r = s as { status: 'won' | 'lost'; guesses: number; max: number };
      return r.status === 'won' ? `${r.guesses}/${r.max}` : `X/${r.max}`;
    }
    if (key === 'trivia' || key === 'quote') {
      const r = s as { score: number; max: number };
      return `${r.score}/${r.max}`;
    }
    if (key === 'connections') {
      const r = s as { status: 'won' | 'lost'; mistakes: number; solved: number };
      return r.status === 'won' ? `✓ ${r.mistakes}m` : `${r.solved}/4`;
    }
    const r = s as { status: 'won' | 'lost'; attempts: number; locked: number };
    return r.status === 'won' ? `${r.attempts}/4 att.` : `${r.locked}/5 locked`;
  };

  return (
    <section className="gauntlet-complete-banner" aria-label="Daily Gauntlet Complete">
      <div className="confetti" aria-hidden="true">
        {Array.from({ length: 28 }).map((_, i) => (
          <span key={i} className="confetti-piece" style={{
            left: `${(i * 37) % 100}%`,
            background: ['#e62429', '#f5b731', '#3b82f6', '#a855f7', '#22c55e', '#fb923c'][i % 6],
            animationDelay: `${(i % 9) * 0.12}s`,
            transform: `rotate(${(i * 53) % 360}deg)`,
          }} />
        ))}
      </div>
      <div className="gcb-top">
        <div className="gcb-badge">
          <TrophyIcon size={22} />
        </div>
        <div className="gcb-copy">
          <div className="gcb-title">Daily Gauntlet Complete!</div>
          <div className="gcb-sub">
            Day #{dayNumber} cleared • <strong>{wins}/7 won</strong> •{' '}
            <span className="gcb-streak"><StreakFlameIcon size={13} /> {overallStreak} day streak</span>
          </div>
        </div>
        <button type="button" className="btn btn-gold gcb-brag-btn" onClick={onBragFull}>
          <BragChatIcon size={15} /> Brag Full Score in Chat
        </button>
      </div>
      <div className="gcb-chips">
        {GAME_META.map(({ key, shortLabel, accent, Icon }) => {
          const st = summary[key]?.status;
          return (
            <div key={key} className={`gcb-chip ${st || ''}`}>
              <Icon size={14} accent={accent} />
              <span>{shortLabel}</span>
              <strong>{chipText(key)}</strong>
            </div>
          );
        })}
      </div>
    </section>
  );
}
