-- Multiplayer tables (SPEC 4.5): how many tables and TURN relay credentials each signed-in host was given per day, so one
-- account cannot ask for them without end (worker/tables/usage.ts). `day` counts days since the epoch (UTC).

CREATE TABLE usage (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('table', 'turn')),
  day INTEGER NOT NULL,
  count INTEGER NOT NULL CHECK (count >= 0),
  PRIMARY KEY (user_id, kind, day)
);
