import React from 'react';
import type { GameKey } from '../lib/types';

export interface IconProps extends React.SVGProps<SVGSVGElement> {
  size?: number;
  accent?: string;
}

const baseProps = (size: number, props: React.SVGProps<SVGSVGElement>) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  xmlns: 'http://www.w3.org/2000/svg',
  'aria-hidden': props['aria-label'] ? undefined : true,
  ...props,
});

/* ============================================================
   BRAND MARK — Avengers-inspired geometric crest
   ============================================================ */
export function BrandMarkIcon({ size = 24, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <circle cx="12" cy="12" r="9.5" stroke="currentColor" strokeWidth="1.8" strokeOpacity="0.92" />
      <path
        d="M12.6 4.2 6.8 18.8h2.8l1.2-3.3h4.1l.9 3.3h2.7L14.3 4.2h-1.7Zm-.9 8.7 1.3-3.7 1 3.7h-2.3Z"
        fill="currentColor"
      />
      <path d="M5.5 14.3c2.2-1.1 7.6-1.9 13-1.4" stroke="#f5b731" strokeWidth="1.6" strokeLinecap="round" />
      <path d="m17.3 11.4 2.1 1.7-2.4 1.3" stroke="#f5b731" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/* ============================================================
   7 DISTINCT CUSTOM MARVEL GAME ICONS
   ============================================================ */

/** Frame Guess: Cinematic film clapperboard + camera aperture */
export function FrameIcon({ size = 24, accent = 'currentColor', ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <rect x="2.5" y="7.5" width="19" height="13" rx="2.5" fill={accent} fillOpacity="0.16" stroke={accent} strokeWidth="1.75" />
      <path d="M3.4 7.5 20.6 3.7l.7 3L4 10.5l-.6-3Z" fill={accent} fillOpacity="0.22" stroke={accent} strokeWidth="1.5" strokeLinejoin="round" />
      <path d="m7.2 6.7 1.8 2.6M11.8 5.7l1.8 2.6M16.4 4.7l1.7 2.5" stroke={accent} strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="12" cy="14.2" r="3.4" stroke={accent} strokeWidth="1.65" />
      <path d="M12 10.8v1.6M12 16v1.6M8.6 14.2h1.6M13.8 14.2h1.6" stroke={accent} strokeWidth="1.25" strokeLinecap="round" strokeOpacity="0.8" />
      <circle cx="12" cy="14.2" r="1.05" fill={accent} />
    </svg>
  );
}

/** Blurry Hero: Concentric focus lens / de-blur iris */
export function BlurIcon({ size = 24, accent = 'currentColor', ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <circle cx="12" cy="12" r="9.25" stroke={accent} strokeWidth="1.5" strokeOpacity="0.32" strokeDasharray="3 2.5" />
      <circle cx="12" cy="12" r="6.4" fill={accent} fillOpacity="0.12" stroke={accent} strokeWidth="1.6" strokeOpacity="0.68" />
      <circle cx="12" cy="12" r="3.5" fill={accent} fillOpacity="0.24" stroke={accent} strokeWidth="1.75" />
      <path d="M12 2.2v2.4M12 19.4v2.4M2.2 12h2.4M19.4 12h2.4" stroke={accent} strokeWidth="1.5" strokeLinecap="round" strokeOpacity="0.7" />
      <circle cx="12" cy="12" r="1.25" fill={accent} />
    </svg>
  );
}

/** Box Office Duel: ticket stub + rising gross arrow */
export function BoxOfficeIcon({ size = 24, accent = 'currentColor', ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M3 8.5A1.5 1.5 0 0 1 4.5 7h15A1.5 1.5 0 0 1 21 8.5v2a2.5 2.5 0 0 0 0 5v2a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5v-2a2.5 2.5 0 0 0 0-5v-2Z" fill={accent} fillOpacity="0.16" stroke={accent} strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M14.5 7v2M14.5 11v2M14.5 15v2" stroke={accent} strokeWidth="1.5" strokeLinecap="round" strokeDasharray="0.1 2.6" />
      <path d="m6 15.5 2.6-3 1.8 1.8L13 10" stroke={accent} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M10.2 10H13v2.8" stroke={accent} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Legacy Zoomed Hero icon (kept for old references) */
export function ZoomIcon({ size = 24, accent = 'currentColor', ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M3 7.5V4.5A1.5 1.5 0 0 1 4.5 3h3M16.5 3h3A1.5 1.5 0 0 1 21 4.5v3M21 16.5v3a1.5 1.5 0 0 1-1.5 1.5h-3M7.5 21h-3A1.5 1.5 0 0 1 3 19.5v-3" stroke={accent} strokeWidth="1.75" strokeLinecap="round" />
      <circle cx="12" cy="12" r="5.5" fill={accent} fillOpacity="0.14" stroke={accent} strokeWidth="1.65" />
      <path d="M12 4.8v3.1M12 16.1v3.1M4.8 12h3.1M16.1 12h3.1" stroke={accent} strokeWidth="1.65" strokeLinecap="round" />
      <circle cx="12" cy="12" r="1.2" fill={accent} />
    </svg>
  );
}

/** MCU Trivia: Avengers-inspired shield / lightning star badge */
export function TriviaIcon({ size = 24, accent = 'currentColor', ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path
        d="M12 2.4 19.5 5.4v6.1c0 4.8-3.1 8.5-7.5 10.1-4.4-1.6-7.5-5.3-7.5-10.1V5.4L12 2.4Z"
        fill={accent}
        fillOpacity="0.16"
        stroke={accent}
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path
        d="M12 5.7 13.7 9.6l4.1.4-3.1 2.7.9 4-3.6-2.1-3.6 2.1.9-4-3.1-2.7 4.1-.4L12 5.7Z"
        fill={accent}
        fillOpacity="0.28"
        stroke={accent}
        strokeWidth="1.35"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Finish the Quote: Comic speech bubble with lightning/quote accent */
export function QuoteIcon({ size = 24, accent = 'currentColor', ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path
        d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8.2a2.5 2.5 0 0 1-2.5 2.5h-6.3L6.6 20.4a.6.6 0 0 1-1-.45V16.2A2.5 2.5 0 0 1 4 13.7V5.5Z"
        fill={accent}
        fillOpacity="0.16"
        stroke={accent}
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path d="M9.6 7.4c-1.1.3-1.8 1.2-1.8 2.4v.4h2v2.1H7.6v-2.4c0-1.6 1-2.8 2.4-3.1M15.4 7.4c-1.1.3-1.8 1.2-1.8 2.4v.4h2v2.1h-2.2v-2.4c0-1.6 1-2.8 2.4-3.1" fill={accent} />
      <path d="m17.5 1.8-.9 2.3h1.6l-1.1 2.2" stroke="#f5b731" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Assemble 4x4: Interlocking 4-tile grid / Tesseract cube */
export function ConnectionsIcon({ size = 24, accent = 'currentColor', ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <rect x="3" y="3" width="8" height="8" rx="2" fill={accent} fillOpacity="0.28" stroke={accent} strokeWidth="1.65" />
      <rect x="13" y="3" width="8" height="8" rx="2" fill={accent} fillOpacity="0.12" stroke={accent} strokeWidth="1.65" />
      <rect x="3" y="13" width="8" height="8" rx="2" fill={accent} fillOpacity="0.12" stroke={accent} strokeWidth="1.65" />
      <rect x="13" y="13" width="8" height="8" rx="2" fill={accent} fillOpacity="0.28" stroke={accent} strokeWidth="1.65" />
      <path d="M11 7h2M7 11v2M17 11v2M11 17h2" stroke={accent} strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="12" cy="12" r="1.4" fill={accent} />
    </svg>
  );
}

/** Sacred Timeline: Branching multiverse timeline / TVA hourglass */
export function TimelineIcon({ size = 24, accent = 'currentColor', ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M3 12h18" stroke={accent} strokeWidth="2" strokeLinecap="round" />
      <path d="M7.5 12c2.5 0 3.2-5.5 6.8-5.5H19" stroke={accent} strokeWidth="1.6" strokeLinecap="round" strokeOpacity="0.88" />
      <path d="M10 12c2.2 0 3.1 5.5 6.4 5.5H19" stroke={accent} strokeWidth="1.6" strokeLinecap="round" strokeOpacity="0.65" />
      <circle cx="5.2" cy="12" r="2" fill={accent} />
      <circle cx="19" cy="6.5" r="1.9" fill={accent} fillOpacity="0.25" stroke={accent} strokeWidth="1.5" />
      <circle cx="19" cy="12" r="1.9" fill={accent} fillOpacity="0.35" stroke={accent} strokeWidth="1.5" />
      <circle cx="19" cy="17.5" r="1.9" fill={accent} fillOpacity="0.2" stroke={accent} strokeWidth="1.5" />
    </svg>
  );
}

/* ============================================================
   MATCHING CRISP UI ICONS
   ============================================================ */

export function CalendarIcon({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <rect x="3" y="4.5" width="18" height="16.5" rx="2.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M8 2.5v4M16 2.5v4M3 9.5h18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="12" cy="15" r="1.5" fill="currentColor" />
    </svg>
  );
}

export function InfinityNavIcon({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path
        d="M6.8 15.8a3.8 3.8 0 1 1 0-7.6c2.6 0 3.9 2.4 5.2 3.8 1.3 1.4 2.6 3.8 5.2 3.8a3.8 3.8 0 1 0 0-7.6c-2.6 0-3.9 2.4-5.2 3.8-1.3 1.4-2.6 3.8-5.2 3.8Z"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function StreakFlameIcon({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path
        d="M12.4 2.5c.4 3.4 2.3 4.8 3.9 6.6a6.4 6.4 0 1 1-9.6 8.3c-1.8-2.3-1.4-5.5.4-7.8.4-.5 1-.1 1 .5.1 1.1.6 2 1.3 2.5-.6-3.7.7-7.2 3-10.1Z"
        fill="currentColor"
        fillOpacity="0.22"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function TrophyIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M7.5 4h9v5.2a4.5 4.5 0 0 1-9 0V4Z" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" />
      <path d="M7.5 5.5H4.8v1.8A3 3 0 0 0 7.5 10.2M16.5 5.5h2.7v1.8a3 3 0 0 1-2.7 2.9" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
      <path d="M12 13.7V17M8.5 20h7M9.7 17h4.6" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  );
}

export function BragChatIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path
        d="M4.5 5.5A2.5 2.5 0 0 1 7 3h10a2.5 2.5 0 0 1 2.5 2.5v7.8A2.5 2.5 0 0 1 17 15.8h-5.8L7 19.6a.55.55 0 0 1-.92-.4v-3.4A2.5 2.5 0 0 1 4.5 13.3V5.5Z"
        fill="currentColor"
        fillOpacity="0.18"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path d="m12.8 6.3-.9 2.6h2.1l-1.9 3.6.7-2.5h-2l2.1-3.7Z" fill="currentColor" />
    </svg>
  );
}

export function StatsChartIcon({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M4 20h16" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      <rect x="5.5" y="12.5" width="3.2" height="5" rx="0.9" fill="currentColor" fillOpacity="0.35" stroke="currentColor" strokeWidth="1.5" />
      <rect x="10.4" y="7" width="3.2" height="10.5" rx="0.9" fill="currentColor" fillOpacity="0.5" stroke="currentColor" strokeWidth="1.5" />
      <rect x="15.3" y="10" width="3.2" height="7.5" rx="0.9" fill="currentColor" fillOpacity="0.35" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

export function ShareIcon({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <circle cx="17.5" cy="5.5" r="2.3" stroke="currentColor" strokeWidth="1.7" />
      <circle cx="6.5" cy="12" r="2.3" stroke="currentColor" strokeWidth="1.7" />
      <circle cx="17.5" cy="18.5" r="2.3" stroke="currentColor" strokeWidth="1.7" />
      <path d="m8.6 10.8 6.8-4.1M8.6 13.2l6.8 4.1" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

export function CheckBadgeIcon({ size = 14, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <circle cx="12" cy="12" r="9.2" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="1.9" />
      <path d="m8.2 12.3 2.6 2.6 5.2-5.4" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function LockIcon({ size = 14, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <rect x="5" y="10.5" width="14" height="10" rx="2.2" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.8" />
      <path d="M8.2 10.5V7.8a3.8 3.8 0 0 1 7.6 0v2.7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="12" cy="15.3" r="1.25" fill="currentColor" />
    </svg>
  );
}

export function UnlockIcon({ size = 14, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <rect x="5" y="10.5" width="14" height="10" rx="2.2" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.8" />
      <path d="M8.2 10.5V7.8a3.8 3.8 0 0 1 7.2-1.6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="12" cy="15.3" r="1.25" fill="currentColor" />
    </svg>
  );
}

export function ChevronLeftIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="m14.8 6-6 6 6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ChevronRightIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="m9.2 6 6 6-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ArrowRightIcon({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M4.5 12h14.5M13.5 6.5 19 12l-5.5 5.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ResetIcon({ size = 14, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M20 12a8 8 0 1 1-2.35-5.65L20 8.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M20 4v4.5h-4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function SparklesIcon({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="m12 3 1.9 5.4L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.6L12 3Z" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round" />
      <path d="M18.8 15.8l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7.7-2Z" fill="currentColor" />
    </svg>
  );
}

export function HelpIcon({ size = 15, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" />
      <path d="M9.4 9.5a2.7 2.7 0 0 1 5.2.9c0 1.6-2.1 2-2.6 3.1" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="12" cy="16.9" r="1.05" fill="currentColor" />
    </svg>
  );
}

export function UserPlusIcon({ size = 14, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <circle cx="9.5" cy="8" r="3.4" stroke="currentColor" strokeWidth="1.8" />
      <path d="M3.5 19.2c.6-3.2 3-5.2 6-5.2s5.4 2 6 5.2M18.5 8v5M16 10.5h5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function LogOutIcon({ size = 14, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M10 4.5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h4M14.5 16l4-4-4-4M18.5 12H9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function CopyIcon({ size = 14, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <rect x="9" y="9" width="11" height="11" rx="2" stroke="currentColor" strokeWidth="1.75" />
      <path d="M6.5 15H5.5a2 2 0 0 1-2-2V5.5a2 2 0 0 1 2-2H13a2 2 0 0 1 2 2v1" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  );
}

export function ShuffleIcon({ size = 14, ...props }: IconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <path d="M3.5 7h3.2c2.2 0 3.7 1.8 5.2 5s3 5 5.2 5H20M17.5 14.5 20.5 17l-3 2.5M3.5 17h3.2c1.6 0 2.9-1 4-2.8M13.5 9.8c1-1.7 2.2-2.8 3.6-2.8H20M17.5 4.5 20.5 7l-3 2.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}


export function WhoSaidIcon({ size = 24, accent = 'currentColor', ...props }: IconProps) {
  return (<svg {...baseProps(size, props)}><circle cx="9" cy="8" r="3.4" fill={accent} fillOpacity="0.18" stroke={accent} strokeWidth="1.7" /><path d="M3.5 19.5c.7-3.4 2.9-5.2 5.5-5.2 1.5 0 2.9.6 3.9 1.8M15.5 12.5h5M15.5 16h3.5" stroke={accent} strokeWidth="1.8" strokeLinecap="round" /></svg>);
}
export function EmojiPlotIcon({ size = 24, accent = 'currentColor', ...props }: IconProps) {
  return (<svg {...baseProps(size, props)}><circle cx="12" cy="12" r="9" fill={accent} fillOpacity="0.14" stroke={accent} strokeWidth="1.7" /><circle cx="8.6" cy="10" r="1.15" fill={accent} /><circle cx="15.4" cy="10" r="1.15" fill={accent} /><path d="M8 15.2c1.1 1.3 2.5 2 4 2s2.9-.7 4-2" stroke={accent} strokeWidth="1.8" strokeLinecap="round" /></svg>);
}
export function CastingIcon({ size = 24, accent = 'currentColor', ...props }: IconProps) {
  return (<svg {...baseProps(size, props)}><path d="M4 20 15.5 4.5a2.1 2.1 0 0 1 3 0l1 1a2.1 2.1 0 0 1 0 3L8 20H4Z" fill={accent} fillOpacity="0.16" stroke={accent} strokeWidth="1.7" strokeLinejoin="round" /><path d="m13.5 6.5 4 4M4 20l1-4 3 3-4 1Z" stroke={accent} strokeWidth="1.6" strokeLinejoin="round" /></svg>);
}

/* ============================================================
   GAME REGISTRY — Single source of truth for icons & accents
   ============================================================ */
export interface GameMeta {
  key: GameKey;
  label: string;
  shortLabel: string;
  accent: string;
  accentSoft: string;
  Icon: React.ComponentType<IconProps>;
}

export const GAME_META: GameMeta[] = [
  { key: 'frame', label: 'Frame Guess', shortLabel: 'Frame', accent: '#e62429', accentSoft: 'rgba(230, 36, 41, 0.18)', Icon: FrameIcon },
  { key: 'blur', label: 'Blurry Hero', shortLabel: 'Blurry', accent: '#f5b731', accentSoft: 'rgba(245, 183, 49, 0.18)', Icon: BlurIcon },
  { key: 'boxoffice', label: 'Box Office Duel', shortLabel: 'Box Office', accent: '#3b82f6', accentSoft: 'rgba(59, 130, 246, 0.18)', Icon: BoxOfficeIcon },
  { key: 'trivia', label: 'Trivia (10)', shortLabel: 'Trivia', accent: '#a855f7', accentSoft: 'rgba(168, 85, 247, 0.18)', Icon: TriviaIcon },
  { key: 'quote', label: 'Quotes (5)', shortLabel: 'Quotes', accent: '#22c55e', accentSoft: 'rgba(34, 197, 94, 0.18)', Icon: QuoteIcon },
  { key: 'connections', label: 'Assemble 4×4', shortLabel: '4×4', accent: '#22d3ee', accentSoft: 'rgba(34, 211, 238, 0.16)', Icon: ConnectionsIcon },
  { key: 'timeline', label: 'Timeline', shortLabel: 'Timeline', accent: '#fb923c', accentSoft: 'rgba(251, 146, 60, 0.18)', Icon: TimelineIcon },
];

export const GAME_META_MAP: Record<GameKey, GameMeta> = Object.fromEntries(
  GAME_META.map((m) => [m.key, m]),
) as Record<GameKey, GameMeta>;
