/**
 * The human seats of the host (issue 753 step 1): what each one has not been sent yet, the queue that applies the
 * actions of several pages one at a time, and the steps a page may see at a table of several humans. Framework-free;
 * `host.ts` uses it.
 */
import type { GameEvent, SeatId } from '@commander-arena/engine';
import type { AppliedStep, LogEntry, Snapshot } from './protocol';

/**
 * One human seat's outbox: the steps and the log lines written in its own words since its last snapshot, the whole
 * log (for an undo), how many snapshots it was sent, and where the snapshots nobody asked for go.
 */
export class SeatOutbox {
  steps: AppliedStep[] = [];
  log: LogEntry[] = [];
  readonly logAll: LogEntry[] = [];
  revision = 0;
  push: ((snapshot: Snapshot) => void) | null = null;
  /** Counts the links made for this seat, so a replaced link cannot act or be pushed to. */
  generation = 0;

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
