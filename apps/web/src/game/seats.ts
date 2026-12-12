/**
 * The human seats of the host (issue 753 step 1): what each one has not been sent yet, the queue that applies the
 * actions of several pages one at a time, and the steps a page may see at a table of several humans. Framework-free;
 * `host.ts` uses it.
 */
import type { GameEvent, SeatId } from '@commander-arena/engine';
import type { AppliedStep, LogEntry, Snapshot } from './protocol';

/**
 * One human seat: its outbox (the steps and the log lines written in its own words since its last snapshot), its whole
 * log (for an undo or a page that comes back), where the snapshots nobody asked for go, and for a guest's seat its
 * connection.
 */
export class HumanSeat {
  steps: AppliedStep[] = [];
  log: LogEntry[] = [];
  readonly logAll: LogEntry[] = [];
  push: ((snapshot: Snapshot) => void) | null = null;
  /** Counts the links made for this seat, so a replaced link cannot act or be pushed to. */
  generation = 0;
  /** A guest's page holds a live link. The host's seat is always connected; a guest's is not until its first link. */
  connected: boolean;
  /** The highest `seq` of the guest's requests handled: a request at or below it is a repeat and is not applied again. */
  lastSeq = 0;
  /** Since when (the host's clock) the game has waited on this seat while it was away; null when it does not. */
  waitSince: number | null = null;

  constructor(connected: boolean) {
    this.connected = connected;
  }

  add(entries: readonly LogEntry[]): void {
    this.log.push(...entries);
    this.logAll.push(...entries);
  }

  /** The steps and lines not sent yet, which are sent now. */
  take(): { steps: AppliedStep[]; log: LogEntry[] } {
    const out = { steps: this.steps, log: this.log };
    this.steps = [];
    this.log = [];
    return out;
  }

  get waiting(): boolean {
    return this.steps.length > 0 || this.log.length > 0;
  }
}

/**
 * The events the page draws from `steps` (the combat animation, `ui/board/combat-effects.ts`). At a table of several
 * humans no page gets any other: a `zoneChanged` or `cardDrawn` names cards a player may not see (card ids follow the
 * decklist), and the page reads the rest from its view and its log.
 */
const DRAWN_EVENTS: ReadonlySet<GameEvent['kind']> = new Set([
  'damageDealt',
  'lifeGained',
  'lifeChanged',
  'poisonChanged',
  'died',
  // The dice overlay (issue 745): a roll is public and names no card.
  'dieRolled',
  'coinFlipped',
]);

/**
 * The steps as `viewer` may see them at a table of several humans: its own actions, nobody else's (a secret choice,
 * CR 614.12a or a secret vote, is an action too), and only the events the page draws.
 */
export function stepsForSeat(steps: readonly AppliedStep[], viewer: SeatId): AppliedStep[] {
  return steps.map((step) => ({
    seat: step.seat,
    action: step.seat === viewer ? step.action : null,
    events: step.events.filter((e) => DRAWN_EVENTS.has(e.kind)),
  }));
}

/** Runs async jobs one at a time, in the order they were queued: the actions of several pages never interleave. */
export class SerialQueue {
  private tail: Promise<unknown> = Promise.resolve();

  run<T>(job: () => Promise<T>): Promise<T> {
    const next = this.tail.then(job);
    // A job that fails fails its own caller; the jobs after it still run.
    this.tail = next.catch(() => undefined);
    return next;
  }
}
