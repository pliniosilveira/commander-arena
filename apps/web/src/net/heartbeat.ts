/**
 * The heartbeat of a multiplayer table's data channel (SPEC 4.5, issue 753 step 4): a connection that died without closing (a
 * laptop lid shut, Wi-Fi gone) is noticed in seconds, instead of after the browser's own ICE timeout of about half a minute.
 *
 * Both pages send a `ping` every `HEARTBEAT_MS` and answer the other's ping at once, so each hears the other at least that often;
 * any frame counts. A page that has heard nothing for `SILENCE_MS` closes the link, and the usual reconnect follows (the guest
 * offers a new connection; the host marks the guest away). A brief stall of the other page, shorter than `SILENCE_MS`, changes
 * nothing.
 *
 * A page that was itself stalled (a long task on its main thread, a laptop waking from sleep) runs its check late, and the frames
 * that arrived meanwhile may still wait behind the check: such a late check starts the silence over instead of counting the stall.
 * An answer to a ping is sent from the message handler, not from a timer, so a background tab whose timers the browser slows down
 * still answers in time.
 */

/** How often each page pings the other, and checks how long it has heard nothing. */
export const HEARTBEAT_MS = 2000;
/** Nothing heard for this long: the connection is dead. Four missed heartbeats, so one slow moment does not end a connection. */
export const SILENCE_MS = 8000;
/** A check this much later than `HEARTBEAT_MS` after the previous one means this page itself was stalled. */
export const STALL_MS = 1500;

export interface SilenceWatchOptions {
  readonly now: () => number;
  readonly silenceMs?: number;
  readonly everyMs?: number;
  readonly stallMs?: number;
}

/** Measures how long a link has been silent. `check` runs every `everyMs`; framework-free, so the tests drive the clock. */
export class SilenceWatch {
  private lastHeard: number;
  private lastCheck: number;
  private readonly silenceMs: number;
  private readonly everyMs: number;
  private readonly stallMs: number;

  constructor(private readonly options: SilenceWatchOptions) {
    const now = options.now();
    this.lastHeard = now;
    this.lastCheck = now;
    this.silenceMs = options.silenceMs ?? SILENCE_MS;
    this.everyMs = options.everyMs ?? HEARTBEAT_MS;
    this.stallMs = options.stallMs ?? STALL_MS;
  }

  /** A frame arrived. */
  heard(): void {
    this.lastHeard = this.options.now();
  }

  /** The periodic check: true once nothing was heard for `silenceMs` while this page itself was running. */
  check(): boolean {
    const now = this.options.now();
    const late = now - this.lastCheck > this.everyMs + this.stallMs;
    this.lastCheck = now;
    // This page was stalled: what the other page sent meanwhile may not have been read yet. The silence starts over.
    if (late) this.lastHeard = now;
    return now - this.lastHeard >= this.silenceMs;
  }
}

/** Where a link's watch gets its clock and timers: the page's, or a test's. */
export interface LinkWatch {
  readonly now: () => number;
  readonly setInterval?: (fn: () => void, ms: number) => unknown;
  readonly clearInterval?: (handle: unknown) => void;
}
