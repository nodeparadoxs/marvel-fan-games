export type GameKey = 'frame' | 'blur' | 'zoom' | 'trivia' | 'quote' | 'connections' | 'timeline';

export interface PublicUser {
  id: string;
  username: string;
  role: 'user' | 'admin';
  created_at: string;
}

export interface CatalogMovie {
  id: string;
  title: string;
  year: number;
  media_type: 'movie' | 'show';
  phase: string;
}

export interface CatalogCharacter {
  id: string;
  name: string;
  actor: string;
  team: string;
}

export interface StreakEntry {
  current: number;
  best: number;
  lastDate: string | null;
  played: number;
  won: number;
}

export interface MovieFeedback {
  year: number;
  yearDir: 'exact' | 'higher' | 'lower';
  phase: string;
  phaseMatch: boolean;
  mediaType: 'movie' | 'show';
  mediaMatch: boolean;
}

export interface CharFeedback {
  team: string;
  teamMatch: boolean;
}

export interface DailyResultsSummary {
  frame?: { status: 'won' | 'lost'; guesses: number; max: number };
  blur?: { status: 'won' | 'lost'; guesses: number; max: number };
  zoom?: { status: 'won' | 'lost'; guesses: number; max: number };
  trivia?: { status: 'won' | 'lost'; score: number; max: number };
  quote?: { status: 'won' | 'lost'; score: number; max: number };
  connections?: { status: 'won' | 'lost'; mistakes: number; solved: number };
  timeline?: { status: 'won' | 'lost'; attempts: number; locked: number };
}

export interface ChatMessage {
  id: string;
  displayName: string;
  isGuest?: boolean;
  isBrag: boolean;
  bragSummary?: Record<string, unknown> | null;
  message: string;
  puzzleDate: string;
  createdAt: string;
}

export interface ConnGroup {
  tier: 'yellow' | 'green' | 'blue' | 'purple';
  category: string;
  items: string[];
}

export interface DailyProgressEntry {
  status: 'in_progress' | 'won' | 'lost';
  state?: any;
  score: number;
  maxScore: number;
}

export interface DailyPayload {
  date: string;
  dayNumber: number;
  isOverride: boolean;
  frame: { frame1Url: string; maxGuesses: number; bonusAfterWrong: number } | null;
  blur: { imageUrl: string; maxGuesses: number } | null;
  zoom: { imageUrl: string; focalX: number; focalY: number; maxGuesses: number } | null;
  trivia: Array<{ id: string; tier: 'easy' | 'medium' | 'hard' | 'deep'; question: string; options: string[]; franchise: string }>;
  quotes: Array<{ id: string; prefix: string; suffix: string; options: string[] }>;
  connections: { id: string; title: string; tiles: string[]; maxMistakes: number } | null;
  timeline: { id: string; title: string; orderMode: 'chronological' | 'release'; events: Array<{ id: string; label: string }>; maxAttempts: number } | null;
  progress?: Record<string, DailyProgressEntry>;
}
