/**
 * The accounts' database behind a small interface (`AccountDb`), so the routes run the same over Cloudflare D1 (`D1AccountDb`, the
 * Worker) and over memory (the tests). The tables are in `migrations/`.
 *
 * The D1 types below are the few members this file calls, written out so the Worker needs no type package.
 */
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
  /** Writes these records, replacing those with the same ids. */
  putDecks(userId: string, decks: readonly SyncDeck[]): Promise<void>;
  /** Removes the user and everything of theirs: campaigns and their scenes, decks, usage, sessions, identities. */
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
    const statements = decks.map((deck) =>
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
    );
    for (let start = 0; start < statements.length; start += BATCH) {
      await this.db.batch(statements.slice(start, start + BATCH));
    }
  }

  async deleteUser(userId: string): Promise<void> {
    // One batch is one transaction: the user is gone with all of theirs, or nothing changed. Not left to the foreign keys' cascade.
    await this.db.batch([
      this.db.prepare('DELETE FROM campaign_scenes WHERE user_id = ?').bind(userId),
      this.db.prepare('DELETE FROM campaigns WHERE user_id = ?').bind(userId),
      this.db.prepare('DELETE FROM decks WHERE user_id = ?').bind(userId),
      this.db.prepare('DELETE FROM usage WHERE user_id = ?').bind(userId),
      this.db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId),
      this.db.prepare('DELETE FROM identities WHERE user_id = ?').bind(userId),
      this.db.prepare('DELETE FROM users WHERE id = ?').bind(userId),
    ]);
  }
}
