-- Isolated, bounded live arena state. No changes to daily games or accounts.
CREATE TABLE IF NOT EXISTS live_gauntlet_state (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  version INTEGER NOT NULL,
  rooms_json TEXT NOT NULL
);
INSERT OR IGNORE INTO live_gauntlet_state (id, version, rooms_json) VALUES (1, 0, '[]');
