/**
 * The heartbeat of a table's data channel (issue 753 step 4): a link that hears nothing for `SILENCE_MS` closes itself, a brief
 * stall of the other page does nothing, a stall of this page is not counted as silence, and each side answers the other's ping.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { GuestGameClient } from '../src/net/guest-client';
import { HEARTBEAT_MS, SILENCE_MS, SilenceWatch, STALL_MS } from '../src/net/heartbeat';
import { HostSession } from '../src/net/host-session';
import { type DataChannelLike, framedLink, type Link } from '../src/net/link';
import { parseGuestMessage, parseHostMessage, type Versions } from '../src/net/wire';

describe('the silence watch', () => {
  /** A clock the test moves, and a check every `HEARTBEAT_MS` as the page's interval runs it. */
  function watch() {
    let now = 0;
    const w = new SilenceWatch({ now: () => now });
    return {
      w,
      /** `ms` pass with the page running: one check every heartbeat. True once a check said dead. */
      run(ms: number, hearEvery: number | null = null): boolean {
        let dead = false;
        for (let t = HEARTBEAT_MS; t <= ms; t += HEARTBEAT_MS) {
          const from = now;
          now = from + HEARTBEAT_MS;
          if (hearEvery !== null && Math.floor(now / hearEvery) > Math.floor(from / hearEvery)) {
            w.heard();
          }
          dead = w.check() || dead;
        }
        return dead;
      },
      stall(ms: number): boolean {
        now += ms;
        return w.check();
      },
    };
  }

  test('a link that hears nothing is dead after SILENCE_MS, not before', () => {
    const { run } = watch();
    expect(run(SILENCE_MS - HEARTBEAT_MS)).toBe(false);
    expect(run(HEARTBEAT_MS)).toBe(true);
  });

  test('frames keep it alive, and a pause shorter than SILENCE_MS does nothing', () => {
    const { w, run } = watch();
    expect(run(60_000, HEARTBEAT_MS)).toBe(false);
    // The other page stalls for six seconds, then talks again.
    expect(run(6000)).toBe(false);
    w.heard();
    expect(run(SILENCE_MS - HEARTBEAT_MS)).toBe(false);
  });

  test('a stall of this page is not silence: the count starts again after it', () => {
    const { stall, run } = watch();
    // This page's own main thread was blocked for 30 seconds (its check came late).
    expect(stall(30_000)).toBe(false);
    expect(run(SILENCE_MS - HEARTBEAT_MS)).toBe(false);
    expect(run(HEARTBEAT_MS)).toBe(true);
  });

  test('a check only slightly late is no stall', () => {
    const { w, stall } = watch();
    w.heard();
    const step = HEARTBEAT_MS + STALL_MS - 1;
    // Checks a little late still count the time between them: dead once SILENCE_MS has passed.
    for (let t = step; t < SILENCE_MS; t += step) expect(stall(step)).toBe(false);
    expect(stall(step)).toBe(true);
  });
});

class FakeChannel implements DataChannelLike {
  readyState = 'open';
  onmessage: ((event: { readonly data: unknown }) => void) | null = null;
  onclose: ((event: unknown) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  other: FakeChannel | null = null;

  send(data: string): void {
    if (this.readyState !== 'open') throw new Error('closed');
    const other = this.other;
    queueMicrotask(() => {
      if (other?.readyState === 'open') other.onmessage?.({ data });
    });
  }

  close(): void {
    for (const end of [this, this.other]) {
      if (end === null || end.readyState === 'closed') continue;
      end.readyState = 'closed';
      queueMicrotask(() => end.onclose?.({}));
    }
  }
}

describe('a watched link', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function pair(): { a: Link; b: Link; ca: FakeChannel; cb: FakeChannel } {
    const ca = new FakeChannel();
    const cb = new FakeChannel();
    ca.other = cb;
    cb.other = ca;
    const watch = { now: () => Date.now() };
    return { a: framedLink(ca, 1 << 20, watch), b: framedLink(cb, 1 << 20, watch), ca, cb };
  }

  test('closes itself after SILENCE_MS without a frame, and stays open while pings flow', async () => {
    const { a, b, ca } = pair();
    let aClosed = false;
    a.onclose = () => {
      aClosed = true;
    };
    b.onmessage = (m) => {
      if ((m as { type?: string }).type === 'ping') b.send({ type: 'pong' });
    };
    a.onmessage = () => undefined;
    // A pings every heartbeat and B answers: a minute goes by.
    const pinger = setInterval(() => a.send({ type: 'ping' }), HEARTBEAT_MS);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(aClosed).toBe(false);
    // The network goes dark without closing anything (A's pings vanish, so B sends nothing back): A notices within SILENCE_MS
    // and one heartbeat.
    ca.other = null;
    await vi.advanceTimersByTimeAsync(SILENCE_MS + HEARTBEAT_MS);
    expect(aClosed).toBe(true);
    clearInterval(pinger);
  });
});

describe('the ping both ways', () => {
  const versions: Versions = { build: 'x', engine: 1, parser: 1 };

  test('the host pings, and the guest answers at once with a pong', () => {
    expect(parseHostMessage({ type: 'ping', at: 5 })).toEqual({ type: 'ping', at: 5 });
    expect(parseGuestMessage({ type: 'pong', at: 5 })).toEqual({ type: 'pong', at: 5 });
    const sent: unknown[] = [];
    const link: Link = {
      onmessage: null,
      onclose: null,
      send: (m) => sent.push(m),
      close: () => undefined,
    };
    const client = new GuestGameClient({ versions });
    client.attach(link);
    link.onmessage?.({ type: 'ping', at: 42 });
    expect(sent.at(-1)).toEqual({ type: 'pong', at: 42 });
  });

  test('the host pings every open connection', () => {
    const session = new HostSession({
      versions,
      hostName: 'Bea',
      maxGuests: 3,
      prepareDeck: async () => ({ ok: false, reason: 'unused' }),
    });
    const sent: unknown[] = [];
    session.attach('PEER0123456789abcdef', {
      onmessage: null,
      onclose: null,
      send: (m) => sent.push(m),
      close: () => undefined,
    });
    session.pingAll(7);
    expect(sent).toContainEqual({ type: 'ping', at: 7 });
  });
});
