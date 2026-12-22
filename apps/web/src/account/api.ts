/** The page's side of the accounts API (`worker/accounts/routes.ts`): plain `fetch` to the site's own `/api/...` addresses. */
import {
  type DeckGame,
  type DeckList,
  type GamesPage,
  type GamesUpload,
  readDeckGame,
  readDeckList,
} from '../../worker/accounts/deck-game-rules';
import { readSyncDeck, type SyncDeck } from '../../worker/accounts/deck-rules';
import { PROVIDER_IDS, type Provider } from '../../worker/accounts/provider-names';

export type { Provider };

export interface AccountUser {
  readonly name: string;
  readonly provider: Provider;
}

export interface AccountStatus {
  /** False where accounts do not work: the Vite dev server, a preview version, a deploy without the database. */
  readonly available: boolean;
  /** The providers set up on the server. */
  readonly providers: readonly Provider[];
  readonly user: AccountUser | null;
}

export const NO_ACCOUNTS: AccountStatus = { available: false, providers: [], user: null };

/** A refused request: `status` 401 means the session ended. */
export class AccountApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'AccountApiError';
  }
}

export interface AccountApi {
  me(): Promise<AccountStatus>;
  getDecks(): Promise<readonly SyncDeck[]>;
  /** Uploads decks; answers every record of the account after the merge. */
  putDecks(decks: readonly SyncDeck[]): Promise<readonly SyncDeck[]>;
  /** The finished games after `cursor` (0: from the first), a page at a time. */
  getGames(cursor: number): Promise<GamesPage>;
  /** Uploads finished games; those the account has already are skipped. */
  putGames(upload: GamesUpload): Promise<void>;
  signOut(): Promise<void>;
  deleteAccount(): Promise<void>;
}

export type AccountFetch = (url: string, init?: RequestInit) => Promise<Response>;

const PROVIDERS: readonly string[] = PROVIDER_IDS;

function statusOf(body: unknown): AccountStatus {
  if (typeof body !== 'object' || body === null) return NO_ACCOUNTS;
  const { available, providers, user } = body as Record<string, unknown>;
  if (available !== true) return NO_ACCOUNTS;
  const list = Array.isArray(providers)
    ? providers.filter((p): p is Provider => typeof p === 'string' && PROVIDERS.includes(p))
    : [];
  const who = user as { name?: unknown; provider?: unknown } | null;
  const signedIn =
    who !== null &&
    typeof who === 'object' &&
    typeof who.name === 'string' &&
    typeof who.provider === 'string' &&
    PROVIDERS.includes(who.provider)
      ? { name: who.name, provider: who.provider as Provider }
      : null;
  return { available: true, providers: list, user: signedIn };
}

async function bodyOf(answer: Response): Promise<unknown> {
  if (!(answer.headers.get('content-type') ?? '').includes('application/json')) return null;
  try {
    return await answer.json();
  } catch {
    return null;
  }
}

/** The answer's JSON body, or an `AccountApiError` with the server's message when it refused. */
export async function checked(answer: Response): Promise<unknown> {
  const body = await bodyOf(answer);
  if (!answer.ok) {
    const message = (body as { error?: unknown } | null)?.error;
    throw new AccountApiError(
      answer.status,
      typeof message === 'string' ? message : `the server answered ${answer.status}`,
    );
  }
  return body;
}

function decksOf(body: unknown): readonly SyncDeck[] {
  const decks = (body as { decks?: unknown } | null)?.decks;
  if (!Array.isArray(decks)) throw new AccountApiError(502, 'the server sent no deck list');
  // The server checked every record before it stored it; a malformed one is still dropped rather than written here.
  const read = decks.map((deck) => readSyncDeck(deck, Number.MAX_SAFE_INTEGER / 2));
  return read.filter((deck): deck is SyncDeck => !('refused' in deck));
}

function gamesOf(body: unknown): GamesPage {
  const { games, lists, cursor, more } = (body ?? {}) as Record<string, unknown>;
  if (!Array.isArray(games) || !Array.isArray(lists) || typeof cursor !== 'number')
    throw new AccountApiError(502, 'the server sent no games');
  return {
    games: games
      .map((game) => readDeckGame(game, Number.MAX_SAFE_INTEGER / 2))
      .filter((game): game is DeckGame => !('refused' in game)),
    lists: lists.map(readDeckList).filter((list): list is DeckList => !('refused' in list)),
    cursor,
    more: more === true,
  };
}

export function createAccountApi(fetchFn: AccountFetch): AccountApi {
  const send = (path: string, method: string, body?: unknown) =>
    fetchFn(path, {
      method,
      credentials: 'same-origin',
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  return {
    async me() {
      try {
        const answer = await fetchFn('/api/me', { credentials: 'same-origin' });
        // The Vite dev server answers the page itself for an unknown path: not JSON, no accounts.
        return answer.ok ? statusOf(await bodyOf(answer)) : NO_ACCOUNTS;
      } catch {
        return NO_ACCOUNTS;
      }
    },
    async getDecks() {
      return decksOf(await checked(await send('/api/decks', 'GET')));
    },
    async putDecks(decks) {
      return decksOf(await checked(await send('/api/decks', 'PUT', { decks })));
    },
    async getGames(cursor) {
      return gamesOf(await checked(await send(`/api/deck-games?after=${cursor}`, 'GET')));
    },
    async putGames(upload) {
      await checked(await send('/api/deck-games', 'PUT', upload));
    },
    async signOut() {
      await checked(await send('/api/auth/logout', 'POST'));
    },
    async deleteAccount() {
      await checked(await send('/api/account', 'DELETE'));
    },
  };
}
