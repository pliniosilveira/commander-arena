-- The provider list moves out of the database and into the Worker (worker/accounts/providers.ts), so adding a sign-in provider
-- (GitHub and Reddit here) needs no migration. SQLite cannot change a CHECK in place: the table is rebuilt, its rows kept.

CREATE TABLE identities_next (
  provider TEXT NOT NULL CHECK (length(provider) BETWEEN 1 AND 32),
  provider_user_id TEXT NOT NULL CHECK (length(provider_user_id) <= 128),
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (provider, provider_user_id)
);
INSERT INTO identities_next (provider, provider_user_id, user_id, created_at)
  SELECT provider, provider_user_id, user_id, created_at FROM identities;
DROP TABLE identities;
ALTER TABLE identities_next RENAME TO identities;
CREATE INDEX identities_user ON identities (user_id);
