// Test doubles of the accounts: an in-memory `AccountDb`, a D1 stand-in over Node's built-in SQLite (to run the real migration and
// SQL of `D1AccountDb`), fake Google and Discord endpoints, and a browser that talks to the routes with its own cookie jar.
// SYNTHETIC: every id, name, token and decklist here is made up.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { SyncDeck } from '../worker/accounts/deck-rules';
import type { AccountsConfig } from '../worker/accounts/http';
import { accountsConfig, handleAccounts } from '../worker/accounts/routes';
import type {
  AccountDb,
  AccountSession,
  AccountUser,
  D1Database,
  D1PreparedStatement,
  Provider,
} from '../worker/accounts/store';

export const ORIGIN = 'https://arena.test';

export class MemoryAccountDb implements AccountDb {
  readonly users = new Map<string, { displayName: string; createdAt: number }>();
  readonly identities = new Map<string, string>();
  readonly sessions = new Map<string, AccountSession>();
  readonly decks = new Map<string, Map<string, SyncDeck>>();

  async findIdentity(provider: Provider, providerUserId: string) {
    return this.identities.get(`${provider}/${providerUserId}`) ?? null;
  }
  async createUser(
    user: { id: string; displayName: string; createdAt: number },
    identity: { provider: Provider; providerUserId: string },
  ) {
    this.users.set(user.id, { displayName: user.displayName, createdAt: user.createdAt });
    this.identities.set(`${identity.provider}/${identity.providerUserId}`, user.id);
  }
  async renameUser(userId: string, displayName: string) {
    const user = this.users.get(userId);
    if (user) user.displayName = displayName;
  }
  async getUser(userId: string): Promise<AccountUser | null> {
    const user = this.users.get(userId);
    const identity = [...this.identities].find(([, id]) => id === userId)?.[0];
    if (!user || !identity) return null;
    return {
      id: userId,
      displayName: user.displayName,
      provider: identity.split('/')[0] as Provider,
    };
  }
  async createSession(tokenHash: string, session: AccountSession & { createdAt: number }) {
    this.sessions.set(tokenHash, { userId: session.userId, expiresAt: session.expiresAt });
  }
  async findSession(tokenHash: string) {
    return this.sessions.get(tokenHash) ?? null;
  }
  async deleteSession(tokenHash: string) {
    this.sessions.delete(tokenHash);
  }
  async deleteExpiredSessions(userId: string, now: number) {
    for (const [hash, session] of this.sessions)
      if (session.userId === userId && session.expiresAt <= now) this.sessions.delete(hash);
  }
  async listDecks(userId: string) {
    return [...(this.decks.get(userId)?.values() ?? [])];
  }
  async putDecks(userId: string, decks: readonly SyncDeck[]) {
    const mine = this.decks.get(userId) ?? new Map<string, SyncDeck>();
    for (const deck of decks) mine.set(deck.id, deck);
    this.decks.set(userId, mine);
  }
  async deleteUser(userId: string) {
    this.decks.delete(userId);
    for (const [hash, session] of this.sessions)
      if (session.userId === userId) this.sessions.delete(hash);
    for (const [key, id] of this.identities) if (id === userId) this.identities.delete(key);
    this.users.delete(userId);
  }
}

/** The few members of `node:sqlite`'s `DatabaseSync` the stand-in calls. */
export interface SqliteLike {
  exec(sql: string): void;
  prepare(sql: string): {
    get(...params: unknown[]): unknown;
    all(...params: unknown[]): unknown[];
    run(...params: unknown[]): unknown;
  };
}

class SqliteStatement implements D1PreparedStatement {
  constructor(
    private readonly db: SqliteLike,
    private readonly sql: string,
    private readonly params: readonly unknown[] = [],
  ) {}
  bind(...values: unknown[]): D1PreparedStatement {
    return new SqliteStatement(this.db, this.sql, values);
  }
  async first<T>(): Promise<T | null> {
    return (this.db.prepare(this.sql).get(...this.params) as T | undefined) ?? null;
  }
  async all<T>(): Promise<{ results: T[] }> {
    return { results: this.db.prepare(this.sql).all(...this.params) as T[] };
  }
  async run(): Promise<unknown> {
    return this.runNow();
  }
  runNow(): unknown {
    return this.db.prepare(this.sql).run(...this.params);
  }
}

/** D1's API over a SQLite database, with the migrations applied and foreign keys on (as D1 has them). */
export function d1Over(db: SqliteLike): D1Database {
  db.exec('PRAGMA foreign_keys = ON');
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../worker/migrations');
  // Every migration in order, as `wrangler d1 migrations apply` runs them.
  for (const file of readdirSync(dir)
    .filter((name) => name.endsWith('.sql'))
    .sort())
    db.exec(readFileSync(path.join(dir, file), 'utf8'));
  return {
    prepare: (sql) => new SqliteStatement(db, sql),
    async batch(statements) {
      // A D1 batch is one transaction.
      db.exec('BEGIN');
      try {
        const results = statements.map((statement) => (statement as SqliteStatement).runNow());
        db.exec('COMMIT');
        return results;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

export interface ProviderCall {
  readonly url: string;
  readonly body: string;
  readonly authorization: string | null;
  readonly userAgent: string | null;
}

/** The providers' token and profile endpoints, answering one made-up user each; every call is recorded. */
export function fakeProviders(profiles: Partial<Record<Provider, Record<string, unknown>>> = {}) {
  const calls: ProviderCall[] = [];
  const fetch = async (url: string, init: RequestInit): Promise<Response> => {
    const headers = new Headers(init.headers);
    calls.push({
      url,
      body: String(init.body ?? ''),
      authorization: headers.get('authorization'),
      userAgent: headers.get('user-agent'),
    });
    const ok = (body: unknown) =>
      new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
    if (url === 'https://oauth2.googleapis.com/token') return ok({ access_token: 'g-access' });
    if (url === 'https://discord.com/api/oauth2/token') return ok({ access_token: 'd-access' });
    if (url === 'https://openidconnect.googleapis.com/v1/userinfo')
      return ok(profiles.google ?? { sub: 'google-user-1', name: 'Ada Lovelace' });
    if (url === 'https://discord.com/api/users/@me')
      return ok(profiles.discord ?? { id: '4242', username: 'ada', global_name: 'Ada L' });
    if (url === 'https://github.com/login/oauth/access_token')
      return ok({ access_token: 'gh-access' });
    if (url === 'https://api.github.com/user')
      return ok(profiles.github ?? { id: 583231, login: 'ada-l', name: null });
    if (url === 'https://www.reddit.com/api/v1/access_token')
      return ok({ access_token: 'r-access' });
    if (url === 'https://oauth.reddit.com/api/v1/me')
      return ok(profiles.reddit ?? { id: 'k2x9', name: 'ada_reddit' });
    return new Response('not found', { status: 404 });
  };
  return { calls, fetch };
}

export function testConfig(
  db: AccountDb,
  fetch: AccountsConfig['fetch'],
  now: () => number,
): AccountsConfig {
  const config = accountsConfig(
    {
      AUTH_ORIGIN: ORIGIN,
      GOOGLE_CLIENT_ID: 'google-client',
      GOOGLE_CLIENT_SECRET: 'google-secret',
      DISCORD_CLIENT_ID: 'discord-client',
      DISCORD_CLIENT_SECRET: 'discord-secret',
      GITHUB_CLIENT_ID: 'github-client',
      GITHUB_CLIENT_SECRET: 'github-secret',
      REDDIT_CLIENT_ID: 'reddit-client',
      REDDIT_CLIENT_SECRET: 'reddit-secret',
    },
    fetch,
    now,
    db,
  );
  if (config === null) throw new Error('no config');
  return config;
}

/** A browser on the site: keeps the cookies the routes set and sends this site's `Origin` on requests that change something. */
export class FakeBrowser {
  readonly cookies = new Map<string, string>();

  constructor(private readonly config: () => AccountsConfig) {}

  async request(pathAndQuery: string, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    const method = init.method ?? 'GET';
    if (method !== 'GET' && !headers.has('origin')) headers.set('origin', ORIGIN);
    // A blank Origin stands for a request that sends none.
    if (headers.get('origin') === '') headers.delete('origin');
    if (this.cookies.size > 0)
      headers.set(
        'cookie',
        [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; '),
      );
    const answer = await handleAccounts(
      new Request(`${ORIGIN}${pathAndQuery}`, { ...init, method, headers }),
      this.config(),
    );
    for (const line of answer.headers.getSetCookie()) {
      const [pair = ''] = line.split(';');
      const at = pair.indexOf('=');
      const name = pair.slice(0, at);
      const value = pair.slice(at + 1);
      if (/Max-Age=0\b/.test(line)) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
    return answer;
  }

  /** The page's `fetch`, for `createAccountApi`. */
  readonly fetch = (url: string, init?: RequestInit) => this.request(url, init);

  /** A whole sign-in: start, the provider's redirect back with a code and the state, the callback. Answers the callback's response. */
  async signIn(provider: Provider, code = 'code-1'): Promise<Response> {
    const start = await this.request(`/api/auth/${provider}/start`);
    const location = new URL(start.headers.get('location') ?? '');
    const state = location.searchParams.get('state') ?? '';
    return this.request(`/api/auth/${provider}/callback?code=${code}&state=${state}`);
  }
}
