-- Isolated, bounded cooperative Incursion rooms. No existing table changes.
CREATE TABLE IF NOT EXISTS incursions (
  id TEXT PRIMARY KEY, state TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 0,
  expires INTEGER NOT NULL, creator TEXT NOT NULL, creator_net TEXT NOT NULL,
  creation_key TEXT NOT NULL UNIQUE, created INTEGER NOT NULL, finished INTEGER NOT NULL DEFAULT 0 CHECK(finished IN (0,1))
);
CREATE INDEX IF NOT EXISTS incursions_expiry ON incursions(expires);
CREATE INDEX IF NOT EXISTS incursions_creator ON incursions(creator,expires,finished);
CREATE INDEX IF NOT EXISTS incursions_network ON incursions(creator_net,created,expires,finished);
