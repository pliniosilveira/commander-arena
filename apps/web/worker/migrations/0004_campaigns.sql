-- The campaign mode (issue 1175): one row per campaign and its journal, one row per scene (worker/campaigns/store.ts).
-- `state` and a scene's `text` are gzipped JSON in base64url, written by the page; the Worker checks their size, not their content.
-- A save names the `version` it started from and is refused when the row has moved on. `write_id` is the last save's own random
-- id: after the save's batch the Worker reads it back to learn whether its save was the one applied.

CREATE TABLE campaigns (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  campaign_id TEXT NOT NULL CHECK (length(campaign_id) BETWEEN 1 AND 64),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  status TEXT NOT NULL CHECK (status IN ('active', 'finished')),
  deck TEXT NOT NULL CHECK (length(deck) <= 32768),
  state TEXT NOT NULL CHECK (length(state) <= 262144),
  version INTEGER NOT NULL CHECK (version >= 1),
  scene_count INTEGER NOT NULL DEFAULT 0 CHECK (scene_count BETWEEN 0 AND 500),
  cost_cents INTEGER NOT NULL DEFAULT 0 CHECK (cost_cents >= 0),
  write_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, campaign_id)
);

CREATE TABLE campaign_scenes (
  user_id TEXT NOT NULL,
  campaign_id TEXT NOT NULL,
  seq INTEGER NOT NULL CHECK (seq BETWEEN 1 AND 500),
  text TEXT NOT NULL CHECK (length(text) BETWEEN 1 AND 16384),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, campaign_id, seq),
  FOREIGN KEY (user_id, campaign_id) REFERENCES campaigns (user_id, campaign_id) ON DELETE CASCADE
);
