/**
 * The account of the page and the sync of its decks (SPEC 4.4). One instance, made in `main.tsx`; the account card reads it with
 * `useSyncExternalStore`.
 *
 * A sync reads the server's records, plans with `planSync` (`worker/accounts/deck-rules.ts`: newest version per deck wins, deletions
 * kept as tombstones), uploads the local winners and writes the server's winners here, from the upload's answer (which holds every
 * record after the merge, so a change another device made meanwhile is not missed). It runs on sign-in, at page load when signed
 * in, shortly after the player saves or deletes a deck, and when the page comes back into view after a minute or more away.
 * Signed out, nothing here calls the server again after the one `GET /api/me`.
 */
import {
  DECK_LIMITS,
  planSync,
  readSyncDeck,
  type SyncDeck,
} from '../../worker/accounts/deck-rules';
import type { DeckRecords } from '../records/record-store';
import {
  type AccountApi,
  AccountApiError,
  type AccountStatus,
  NO_ACCOUNTS,
  type Provider,
} from './api';
import { syncRecords } from './sync-records';
import type { SyncedDeckStore } from './synced-decks';

export type SyncStatus =
  | { readonly kind: 'idle' }
  | { readonly kind: 'syncing' }
  /** `skipped`: decks too large to upload, kept on this device only. */
  | {
      readonly kind: 'synced';
      readonly at: number;
      readonly skipped: number;
      /** Why the decks' records did not sync, when only they did not. */
      readonly recordProblem?: string;
    }
  | { readonly kind: 'failed'; readonly message: string };

/** What the start screen says after a sign-in, a sign-out or a deletion. */
export type AccountNotice = 'signed-in' | 'cancelled' | 'failed' | 'signed-out' | 'deleted';

export interface AccountView {
  /** True until the first answer of `GET /api/me`. */
  readonly loading: boolean;
  readonly status: AccountStatus;
  readonly sync: SyncStatus;
  readonly notice: AccountNotice | null;
  /** A sign-out or a deletion is on its way. */
  readonly busy: boolean;
  /** Why the last sign-out or deletion failed. */
  readonly error: string | null;
}

export interface AccountSyncOptions {
  readonly api: AccountApi;
  readonly decks: SyncedDeckStore;
  /** The finished games of the decks; without them only the decks sync. */
  readonly records?: DeckRecords;
  /** Milliseconds since the epoch. */
  readonly now: () => number;
  /** Sends the browser to an address: the sign-in leaves the page. */
  readonly navigate: (url: string) => void;
  readonly setTimer?: (run: () => void, ms: number) => unknown;
  readonly clearTimer?: (timer: unknown) => void;
  /** How long after a deck change the upload waits, so a burst of changes is one upload. */
  readonly delayMs?: number;
}

/** A page back in view syncs when the last sync is older than this. */
const STALE_MS = 60_000;

/** An upload's share of the server's body limit, leaving room for the JSON around the decks. */
const CHUNK_BYTES = DECK_LIMITS.bodyBytes * 0.75;

/** Uploads in parts the server accepts: at most `perRequest` decks and `CHUNK_BYTES` each. */
function chunks(decks: readonly SyncDeck[]): SyncDeck[][] {
  const parts: SyncDeck[][] = [];
  let part: SyncDeck[] = [];
  let bytes = 0;
  for (const deck of decks) {
    const size = (deck.text.length + deck.name.length) * 3 + 200;
    if (part.length > 0 && (part.length >= DECK_LIMITS.perRequest || bytes + size > CHUNK_BYTES)) {
      parts.push(part);
      part = [];
      bytes = 0;
    }
    part.push(deck);
    bytes += size;
  }
  if (part.length > 0) parts.push(part);
  return parts;
}

function messageOf(error: unknown): string {
  if (error instanceof AccountApiError) return error.message;
  return 'the server could not be reached';
}

export class AccountSync {
  private state: AccountView = {
    loading: true,
    status: NO_ACCOUNTS,
    sync: { kind: 'idle' },
    notice: null,
    busy: false,
    error: null,
  };
  private readonly listeners = new Set<() => void>();
  private running: Promise<void> | null = null;
  private again = false;
  private timer: unknown = null;
  private lastSync = 0;
  private readonly setTimer: (run: () => void, ms: number) => unknown;
  private readonly clearTimer: (timer: unknown) => void;

  constructor(private readonly options: AccountSyncOptions) {
    this.setTimer = options.setTimer ?? ((run, ms) => setTimeout(run, ms));
    this.clearTimer =
      options.clearTimer ?? ((timer) => clearTimeout(timer as ReturnType<typeof setTimeout>));
    options.decks.onLocalChange(() => this.syncSoon());
    options.records?.onLocalChange(() => this.syncSoon());
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly view = (): AccountView => this.state;

  /** The clock the sync uses: the card says "synced 5 minutes ago" by it. */
  readonly now = (): number => this.options.now();

  private set(next: Partial<AccountView>): void {
    this.state = { ...this.state, ...next };
    for (const listener of [...this.listeners]) listener();
  }

  /** Reads the account once at page load, with the outcome of a sign-in that just came back; syncs when signed in. */
  async start(notice: AccountNotice | null = null): Promise<void> {
    const status = await this.options.api.me();
    this.set({ loading: false, status, notice: status.available ? notice : null });
    if (status.user !== null) await this.syncNow();
    // Asked and not signed in (not merely offline): the session ended while the page was closed.
    else if (status.available) await this.options.records?.leaveAccount();
  }

  signIn(provider: Provider): void {
    this.options.navigate(`/api/auth/${provider}/start`);
  }

  async signOut(): Promise<void> {
    await this.leave(() => this.options.api.signOut(), 'signed-out');
  }

  /** Deletes the account and the server's copy of the decks. The decks on this device stay. */
  async deleteAccount(): Promise<void> {
    await this.leave(() => this.options.api.deleteAccount(), 'deleted');
  }

  private async leave(call: () => Promise<void>, notice: AccountNotice): Promise<void> {
    this.set({ busy: true, error: null });
    try {
      await call();
      this.cancelTimer();
      // A sync still running would write to the record after it was let go.
      await this.running;
      await this.options.records?.leaveAccount();
      this.set({
        busy: false,
        notice,
        status: { ...this.state.status, user: null },
        sync: { kind: 'idle' },
      });
    } catch (error) {
      this.set({ busy: false, error: messageOf(error) });
    }
  }

  dismissNotice(): void {
    this.set({ notice: null });
  }

  /** A sync after the player's changes settle. Nothing when signed out. */
  syncSoon(): void {
    if (this.state.status.user === null) return;
    this.cancelTimer();
    this.timer = this.setTimer(() => {
      this.timer = null;
      void this.syncNow();
    }, this.options.delayMs ?? 1500);
  }

  /** A sync when the page comes back into view and the last one is a minute old or more. */
  syncIfStale(): void {
    if (this.state.status.user === null || this.running !== null) return;
    if (this.options.now() - this.lastSync >= STALE_MS) void this.syncNow();
  }

  /** Syncs now; a call during a sync runs one more after it. */
  syncNow(): Promise<void> {
    if (this.state.status.user === null) return Promise.resolve();
    if (this.running !== null) {
      this.again = true;
      return this.running;
    }
    this.running = this.run().finally(() => {
      this.running = null;
      if (this.again) {
        this.again = false;
        void this.syncNow();
      }
    });
    return this.running;
  }

  /** Resolves once no sync is running or queued. */
  async idle(): Promise<void> {
    while (this.running !== null) await this.running;
  }

  private cancelTimer(): void {
    if (this.timer !== null) this.clearTimer(this.timer);
    this.timer = null;
  }

  private async run(): Promise<void> {
    const { api, decks, records, now } = this.options;
    this.set({ sync: { kind: 'syncing' } });
    try {
      const local = await decks.syncDecks();
      let remote = await api.getDecks();
      const plan = planSync(local, remote);
      // A deck the server would refuse (a list over the size limit) stays on this device and is not sent.
      const upload = plan.upload.filter((deck) => !('refused' in readSyncDeck(deck, now())));
      for (const part of chunks(upload)) remote = await api.putDecks(part);
      // What to write here is planned again against the server's answer: it includes the upload and what others sent meanwhile.
      await decks.apply(upload.length === 0 ? plan.apply : planSync(local, remote).apply);
      const recordProblem = records === undefined ? null : await this.trySyncRecords(api, records);
      this.lastSync = now();
      this.set({
        sync: {
          kind: 'synced',
          at: this.lastSync,
          skipped: plan.upload.length - upload.length,
          ...(recordProblem === null ? {} : { recordProblem }),
        },
      });
    } catch (error) {
      if (error instanceof AccountApiError && error.status === 401) {
        // The session ended (30 days, or a sign-out elsewhere): signed out here too.
        this.cancelTimer();
        await records?.leaveAccount();
        this.set({ status: { ...this.state.status, user: null }, sync: { kind: 'idle' } });
        return;
      }
      this.set({ sync: { kind: 'failed', message: messageOf(error) } });
    }
  }

  /** The records after the decks: a failure of theirs does not undo the decks' sync. Answers why it failed, or null. */
  private async trySyncRecords(api: AccountApi, records: DeckRecords): Promise<string | null> {
    try {
      const decks = await this.options.decks.syncDecks();
      const live = new Set(decks.filter((deck) => !deck.deleted).map((deck) => deck.id));
      await syncRecords(api, records, live, this.options.now());
      return null;
    } catch (error) {
      if (error instanceof AccountApiError && error.status === 401) throw error;
      return messageOf(error);
    }
  }
}
