export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  TOKEN_SECRET?: string;
  ADMIN_SETUP_TOKEN?: string;
}

export interface UserRow {
  id: string;
  username: string;
  password_hash: string;
  password_salt: string;
  role: 'user' | 'admin';
  created_at: string;
}

export interface PublicUser {
  id: string;
  username: string;
  role: 'user' | 'admin';
  created_at: string;
}

export interface StreakRow {
  game_key: string;
  current_streak: number;
  best_streak: number;
  last_played_date: string | null;
  total_played: number;
  total_won: number;
}

export interface ConnGroup {
  tier: 'yellow' | 'green' | 'blue' | 'purple';
  category: string;
  items: string[];
}

export interface TimelineEvent {
  label: string;
  year: string;
  note: string;
}
