-- Assemble Daily (Marvel Fan Games) D1 Schema

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS user_streaks (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  game_key TEXT NOT NULL,
  current_streak INTEGER NOT NULL DEFAULT 0,
  best_streak INTEGER NOT NULL DEFAULT 0,
  last_played_date TEXT,
  total_played INTEGER NOT NULL DEFAULT 0,
  total_won INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, game_key)
);

CREATE TABLE IF NOT EXISTS daily_progress (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  puzzle_date TEXT NOT NULL,
  game_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'won', 'lost')),
  guesses_json TEXT NOT NULL DEFAULT '[]',
  score INTEGER NOT NULL DEFAULT 0,
  max_score INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, puzzle_date, game_key)
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  display_name TEXT NOT NULL,
  is_brag INTEGER NOT NULL DEFAULT 0,
  brag_summary_json TEXT,
  message TEXT NOT NULL,
  puzzle_date TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_chat_created ON chat_messages(created_at DESC);

CREATE TABLE IF NOT EXISTS content_movies (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  year INTEGER NOT NULL,
  media_type TEXT NOT NULL DEFAULT 'movie' CHECK (media_type IN ('movie', 'show')),
  phase TEXT NOT NULL DEFAULT 'MCU',
  frame1_url TEXT NOT NULL,
  frame1_hint TEXT NOT NULL DEFAULT '',
  frame2_url TEXT NOT NULL,
  frame2_hint TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS content_characters (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  actor TEXT NOT NULL,
  team TEXT NOT NULL,
  image_url TEXT NOT NULL,
  focal_x INTEGER NOT NULL DEFAULT 50,
  focal_y INTEGER NOT NULL DEFAULT 32,
  hint TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS content_trivia (
  id TEXT PRIMARY KEY,
  tier TEXT NOT NULL CHECK (tier IN ('easy', 'medium', 'hard', 'deep')),
  question TEXT NOT NULL,
  options_json TEXT NOT NULL,
  correct_index INTEGER NOT NULL,
  explanation TEXT NOT NULL,
  franchise TEXT NOT NULL DEFAULT 'MCU',
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS content_quotes (
  id TEXT PRIMARY KEY,
  prefix TEXT NOT NULL,
  missing_phrase TEXT NOT NULL,
  suffix TEXT NOT NULL DEFAULT '',
  options_json TEXT NOT NULL,
  correct_index INTEGER NOT NULL,
  character_name TEXT NOT NULL,
  source_title TEXT NOT NULL,
  year INTEGER NOT NULL,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS content_connections (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  groups_json TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS content_timelines (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  events_json TEXT NOT NULL,
  order_mode TEXT NOT NULL DEFAULT 'chronological' CHECK (order_mode IN ('chronological', 'release')),
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS daily_schedule (
  puzzle_date TEXT PRIMARY KEY,
  day_number INTEGER NOT NULL,
  frame_movie_id TEXT NOT NULL,
  blur_char_id TEXT NOT NULL,
  zoom_char_id TEXT NOT NULL,
  trivia_ids_json TEXT NOT NULL,
  quote_ids_json TEXT NOT NULL,
  connection_id TEXT NOT NULL,
  timeline_id TEXT NOT NULL,
  is_override INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS image_proxy_tokens (
  token TEXT PRIMARY KEY,
  source_url TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL
);
