/**
 * The accounts' database behind a small interface (`AccountDb`), so the routes run the same over Cloudflare D1 (`D1AccountDb`, the
 * Worker) and over memory (the tests). The tables are in `migrations/`.
 *
 * The D1 types below are the few members this file calls, written out so the Worker needs no type package.
 */
import {
  type DeckGame,
  type DeckList,
  dropsRecord,
  type GamesPage,
  type GamesUpload,
} from './deck-game-rules';
import type { SyncDeck } from './deck-rules';
import { isProvider, type Provider } from './provider-names';

export type { Provider };

export interface AccountUser {
  readonly id: string;
  readonly displayName: string;
  /** The provider the user signs in with. */
  readonly provider: Provider;
}

export interface AccountSession {
  readonly userId: string;
  /** Milliseconds since the epoch. */
  readonly expiresAt: number;
}

export interface AccountDb {
  /** The user id an identity belongs to, or null for a first sign-in. */
  findIdentity(provider: Provider, providerUserId: string): Promise<string | null>;
  /** A new user with its one identity. */
  createUser(
    user: { readonly id: string; readonly displayName: string; readonly createdAt: number },
    identity: { readonly provider: Provider; readonly providerUserId: string },
  ): Promise<void>;
  /** The provider's display name may change between sign-ins. */
  renameUser(userId: string, displayName: string): Promise<void>;
  getUser(userId: string): Promise<AccountUser | null>;
  createSession(
    tokenHash: string,
    session: AccountSession & { readonly createdAt: number },
  ): Promise<void>;
  findSession(tokenHash: string): Promise<AccountSession | null>;
  deleteSession(tokenHash: string): Promise<void>;
  /** Forgets the user's sessions that ended before `now`. */
  deleteExpiredSessions(userId: string, now: number): Promise<void>;
  /** Every deck record of the user, tombstones included. */
  listDecks(userId: string): Promise<SyncDeck[]>;
  /** Writes these records, replacing those with the same ids. A deleted deck's games and card lists go with it (`dropsRecord`). */
  putDecks(userId: string, decks: readonly SyncDeck[]): Promise<void>;
  /** At most `limit` games after `cursor`, in the order they were added, with the lists they name. */
  listDeckGames(userId: string, cursor: number, limit: number): Promise<GamesPage>;
  /** Adds the games and lists the user does not have yet. */
  addDeckGames(userId: string, upload: GamesUpload): Promise<void>;
  countDeckGames(userId: string): Promise<{ readonly games: number; readonly lists: number }>;
  /** Removes the user and everything of theirs: campaigns and their scenes, decks and their games, usage, sessions, identities. */
  deleteUser(userId: string): Promise<void>;
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ readonly results: T[] }>;
  run(): Promise<unknown>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch(statements: D1PreparedStatement[]): Promise<unknown[]>;
}

interface DeckRow {
  readonly deck_id: string;
  readonly name: string;
  readonly text: string;
  readonly precon_id: string | null;
  readonly updated_at: number;
  readonly deleted: number;
}

interface GameRow {
  readonly seq: number;
  readonly game_id: string;
  readonly deck_id: string;
  readonly list_key: string;
  readonly played_at: number;
  readonly outcome: DeckGame['outcome'];
  readonly round: number;
  readonly reason: DeckGame['reason'];
  readonly seats: number;
}

/** D1 runs at most this many statements in one batch comfortably; larger uploads are split. */
const BATCH = 50;

export class D1AccountDb implements AccountDb {
  constructor(private readonly db: D1Database) {}

  async findIdentity(provider: Provider, providerUserId: string): Promise<string | null> {
    const row = await this.db
      .prepare('SELECT user_id FROM identities WHERE provider = ? AND provider_user_id = ?')
      .bind(provider, providerUserId)
      .first<{ user_id: string }>();
    return row?.user_id ?? null;
  }

  async createUser(
    user: { readonly id: string; readonly displayName: string; readonly createdAt: number },
    identity: { readonly provider: Provider; readonly providerUserId: string },
  ): Promise<void> {
    await this.db.batch([
      this.db
        .prepare('INSERT INTO users (id, display_name, created_at) VALUES (?, ?, ?)')
        .bind(user.id, user.displayName, user.createdAt),
      this.db
        .prepare(
          'INSERT INTO identities (provider, provider_user_id, user_id, created_at) VALUES (?, ?, ?, ?)',
        )
        .bind(identity.provider, identity.providerUserId, user.id, user.createdAt),
    ]);
  }

  async renameUser(userId: string, displayName: string): Promise<void> {
    await this.db
      .prepare('UPDATE users SET display_name = ? WHERE id = ?')
      .bind(displayName, userId)
      .run();
  }

  async getUser(userId: string): Promise<AccountUser | null> {
    const row = await this.db
      .prepare(
        'SELECT u.id, u.display_name, i.provider FROM users u JOIN identities i ON i.user_id = u.id WHERE u.id = ? LIMIT 1',
      )
      .bind(userId)
      .first<{ id: string; display_name: string; provider: string }>();
    if (row === null || !isProvider(row.provider)) return null;
    return { id: row.id, displayName: row.display_name, provider: row.provider as Provider };
  }

  async createSession(
    tokenHash: string,
    session: AccountSession & { readonly createdAt: number },
  ): Promise<void> {
    await this.db
      .prepare(
        'INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
      )
      .bind(tokenHash, session.userId, session.createdAt, session.expiresAt)
      .run();
  }

  async findSession(tokenHash: string): Promise<AccountSession | null> {
    const row = await this.db
      .prepare('SELECT user_id, expires_at FROM sessions WHERE token_hash = ?')
      .bind(tokenHash)
      .first<{ user_id: string; expires_at: number }>();
    return row === null ? null : { userId: row.user_id, expiresAt: row.expires_at };
  }

  async deleteSession(tokenHash: string): Promise<void> {
    await this.db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
  }

  async deleteExpiredSessions(userId: string, now: number): Promise<void> {
    await this.db
      .prepare('DELETE FROM sessions WHERE user_id = ? AND expires_at <= ?')
      .bind(userId, now)
      .run();
  }

  async listDecks(userId: string): Promise<SyncDeck[]> {
    const { results } = await this.db
      .prepare(
        'SELECT deck_id, name, text, precon_id, updated_at, deleted FROM decks WHERE user_id = ?',
      )
      .bind(userId)
      .all<DeckRow>();
    return results.map((row) => ({
      id: row.deck_id,
      name: row.name,
      text: row.text,
      ...(row.precon_id === null ? {} : { preconId: row.precon_id }),
      updatedAt: row.updated_at,
      deleted: row.deleted === 1,
    }));
  }

  async putDecks(userId: string, decks: readonly SyncDeck[]): Promise<void> {
    const statements = decks.flatMap((deck) => [
      this.db
        .prepare(
          `INSERT INTO decks (user_id, deck_id, name, text, precon_id, updated_at, deleted) VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (user_id, deck_id) DO UPDATE SET name = excluded.name, text = excluded.text,
             precon_id = excluded.precon_id, updated_at = excluded.updated_at, deleted = excluded.deleted`,
        )
        .bind(
          userId,
          deck.id,
          deck.name,
          deck.text,
          deck.preconId ?? null,
          deck.updatedAt,
          deck.deleted ? 1 : 0,
        ),
      ...(dropsRecord(deck)
        ? ['deck_games', 'deck_lists'].map((table) =>
            this.db
              .prepare(`DELETE FROM ${table} WHERE user_id = ? AND deck_id = ?`)
              .bind(userId, deck.id),
          )
        : []),
    ]);
    await this.inBatches(statements);
  }

  private async inBatches(statements: readonly D1PreparedStatement[]): Promise<void> {
    for (let start = 0; start < statements.length; start += BATCH) {
      await this.db.batch(statements.slice(start, start + BATCH));
    }
  }

  async listDeckGames(userId: string, cursor: number, limit: number): Promise<GamesPage> {
    const { results } = await this.db
      .prepare(
        `SELECT seq, game_id, deck_id, list_key, played_at, outcome, round, reason, seats FROM deck_games
         WHERE user_id = ? AND seq > ? ORDER BY seq LIMIT ?`,
      )
      .bind(userId, cursor, limit + 1)
      .all<GameRow>();
    const rows = results.slice(0, limit);
    const last = rows.at(-1)?.seq ?? cursor;
    const lists =
      rows.length === 0
        ? []
        : (
            await this.db
              .prepare(
                `SELECT deck_id AS deckId, list_key AS key, cards FROM deck_lists l WHERE user_id = ? AND EXISTS (
                   SELECT 1 FROM deck_games g WHERE g.user_id = l.user_id AND g.deck_id = l.deck_id
                     AND g.list_key = l.list_key AND g.seq > ? AND g.seq <= ?)`,
              )
              .bind(userId, cursor, last)
              .all<DeckList>()
          ).results;
    return {
      games: rows.map((row) => ({
        id: row.game_id,
        deckId: row.deck_id,
        listKey: row.list_key,
        playedAt: row.played_at,
        outcome: row.outcome,
        round: row.round,
        reason: row.reason,
        seats: row.seats,
      })),
      lists: lists.map(({ deckId, key, cards }) => ({ deckId, key, cards })),
      cursor: last,
      more: results.length > limit,
    };
  }

  async addDeckGames(userId: string, { games, lists }: GamesUpload): Promise<void> {
    // The lists first: a game names its list.
    await this.inBatches([
      ...lists.map((list) =>
        this.db
          .prepare(
            'INSERT INTO deck_lists (user_id, deck_id, list_key, cards) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING',
          )
          .bind(userId, list.deckId, list.key, list.cards),
      ),
      ...games.map((game) =>
        this.db
          .prepare(
            `INSERT INTO deck_games (user_id, game_id, deck_id, list_key, played_at, outcome, round, reason, seats)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (user_id, game_id) DO NOTHING`,
          )
          .bind(
            userId,
            game.id,
            game.deckId,
            game.listKey,
            game.playedAt,
            game.outcome,
            game.round,
            game.reason,
            game.seats,
          ),
      ),
    ]);
  }

  async countDeckGames(userId: string): Promise<{ games: number; lists: number }> {
    const row = await this.db
      .prepare(
        `SELECT (SELECT COUNT(*) FROM deck_games WHERE user_id = ?) AS games,
           (SELECT COUNT(*) FROM deck_lists WHERE user_id = ?) AS lists`,
      )
      .bind(userId, userId)
      .first<{ games: number; lists: number }>();
    return { games: row?.games ?? 0, lists: row?.lists ?? 0 };
  }

  async deleteUser(userId: string): Promise<void> {
    // One batch is one transaction: the user is gone with all of theirs, or nothing changed. Not left to the foreign keys' cascade.
    await this.db.batch([
      this.db.prepare('DELETE FROM campaign_scenes WHERE user_id = ?').bind(userId),
      this.db.prepare('DELETE FROM campaigns WHERE user_id = ?').bind(userId),
      this.db.prepare('DELETE FROM deck_games WHERE user_id = ?').bind(userId),
      this.db.prepare('DELETE FROM deck_lists WHERE user_id = ?').bind(userId),
      this.db.prepare('DELETE FROM decks WHERE user_id = ?').bind(userId),
      this.db.prepare('DELETE FROM usage WHERE user_id = ?').bind(userId),
      this.db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId),
      this.db.prepare('DELETE FROM identities WHERE user_id = ?').bind(userId),
      this.db.prepare('DELETE FROM users WHERE id = ?').bind(userId),
    ]);
  }
}
