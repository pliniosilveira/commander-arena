-- The record of each deck (issue 1222): one row per finished game and one per card list a deck was played with. Rows are written
-- once and never changed, so two devices can add to them without a merge. `seq` orders the games as the server got them: a page
-- asks for those after the last one it has. Wins, averages and version numbers are worked out by the page.
-- `deck_id` is a deck of `decks`, or `precon:<precon id>` also for a precon the player never edited (which has no row there).

CREATE TABLE deck_lists (
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  deck_id TEXT NOT NULL CHECK (length(deck_id) <= 120),
  list_key TEXT NOT NULL CHECK (length(list_key) = 16),
  cards TEXT NOT NULL CHECK (length(cards) BETWEEN 1 AND 16384),
  PRIMARY KEY (user_id, deck_id, list_key)
);

CREATE TABLE deck_games (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  game_id TEXT NOT NULL CHECK (length(game_id) <= 64),
  deck_id TEXT NOT NULL,
  list_key TEXT NOT NULL,
  played_at INTEGER NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('win', 'lose', 'draw')),
  round INTEGER NOT NULL CHECK (round BETWEEN 0 AND 10000),
  reason TEXT CHECK (reason IS NULL OR length(reason) <= 32),
  seats INTEGER NOT NULL CHECK (seats BETWEEN 2 AND 8),
  UNIQUE (user_id, game_id),
  FOREIGN KEY (user_id, deck_id, list_key) REFERENCES deck_lists (user_id, deck_id, list_key) ON DELETE CASCADE
);
CREATE INDEX deck_games_order ON deck_games (user_id, seq);
CREATE INDEX deck_games_list ON deck_games (user_id, deck_id, list_key);
