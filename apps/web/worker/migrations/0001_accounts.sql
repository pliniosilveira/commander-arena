-- Optional accounts (SPEC 4.4): sign-in with Google or Discord, and the player's saved decks.
-- No e-mail, no password and no provider token is ever stored: only the provider's user id, a display name, the hash of
-- each session token and the decks. Times are milliseconds since the epoch.

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL CHECK (length(display_name) <= 64),
  created_at INTEGER NOT NULL
);

-- One sign-in method of a user: the provider and the user id the provider gave. One identity per user in this version.
CREATE TABLE identities (
  provider TEXT NOT NULL CHECK (provider IN ('google', 'discord')),
  provider_user_id TEXT NOT NULL CHECK (length(provider_user_id) <= 128),
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (provider, provider_user_id)
);
CREATE INDEX identities_user ON identities (user_id);

-- A signed-in browser. The cookie holds a random token; only its SHA-256 (hex) is stored, so a copy of this table signs no one in.
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY CHECK (length(token_hash) = 64),
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions (user_id);

-- The player's decks, in the shape of the page's saved decks (apps/web/src/import/types.ts, SavedDeck): a saved deck has an id
-- `deck-...`, an edited precon `precon:<precon id>` and its precon_id. A deleted deck stays as a tombstone (deleted = 1, empty
-- name and text), so a device that still has it learns it was deleted. The newest updated_at wins (worker/accounts/deck-rules.ts).
CREATE TABLE decks (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  deck_id TEXT NOT NULL CHECK (length(deck_id) <= 120),
  name TEXT NOT NULL CHECK (length(name) <= 200),
  text TEXT NOT NULL CHECK (length(text) <= 32768),
  precon_id TEXT CHECK (precon_id IS NULL OR length(precon_id) <= 110),
  updated_at INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0 CHECK (deleted IN (0, 1)),
  PRIMARY KEY (user_id, deck_id)
);
