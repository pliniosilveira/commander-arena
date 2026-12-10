/**
 * The data channel protocol of a multiplayer table (issue 753 step 2) with no network: the host's `HostSession` and a guest's
 * `GuestGameClient` speak through a pair of fake data channels (`framedLink` over them, so every message is framed, sent as JSON
 * text and read back, as on a real channel), and the game is a real `GameHost` in process.
 */
import type { ReplayDeck } from '@commander-arena/cards';
import type { Action, PendingDecision } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { GameHost } from '../src/game/host';
import type { NewGameOptions, Snapshot } from '../src/game/protocol';
import { GuestGameClient, type GuestStatus } from '../src/net/guest-client';
import { HostSession } from '../src/net/host-session';
import { type DataChannelLike, framedLink, type Link } from '../src/net/link';
import {
  Deframer,
  FRAME_BYTES,
  Framer,
  MAX_GUEST_MESSAGE_CHARS,
  MAX_HOST_MESSAGE_CHARS,
  parseGuestMessage,
  type Versions,
} from '../src/net/wire';

/** Game-playing tests: CI runs four to five times slower than a laptop. */
const GAME_TIMEOUT_MS = 120_000;
const VERSIONS: Versions = { build: 'abc1234', engine: 70, parser: 80 };
// SYNTHETIC: a made-up deck record; the host's `prepareDeck` below does not read its list.
const DECK: ReplayDeck = { name: 'Swamp Forest', decklist: '1 Synthetic Card' };
const BAD_DECK: ReplayDeck = { name: 'Too Small', decklist: 'bad' };

class FakeChannel implements DataChannelLike {
  readyState = 'open';
  onmessage: ((event: { readonly data: unknown }) => void) | null = null;
  onclose: ((event: unknown) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  other: FakeChannel | null = null;
  /** Frames sent, to check their size. */
  readonly sent: string[] = [];

  send(data: string): void {
    if (this.readyState !== 'open') throw new Error('closed');
    this.sent.push(data);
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

function linkPair(): { host: Link; guest: Link; hostChannel: FakeChannel; cut: () => void } {
  const a = new FakeChannel();
  const b = new FakeChannel();
  a.other = b;
  b.other = a;
  return {
    host: framedLink(a, MAX_GUEST_MESSAGE_CHARS),
    guest: framedLink(b, MAX_HOST_MESSAGE_CHARS),
    hostChannel: a,
    cut: () => a.close(),
  };
}

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

async function until(check: () => boolean, what: string): Promise<void> {
  for (let i = 0; i < 500; i += 1) {
    if (check()) return;
    await settle();
  }
  throw new Error(`timed out waiting for ${what}`);
}

function session() {
  return new HostSession({
    versions: VERSIONS,
    hostName: 'Bea',
    maxGuests: 1,
    prepareDeck: async (deck) =>
      deck.decklist === 'bad'
        ? { ok: false, reason: 'The deck has 98 cards.' }
        : { ok: true, deck: { cards: [], commanders: [] } },
  });
}

function guestClient(deck: ReplayDeck = DECK, versions: Versions = VERSIONS) {
  const statuses: GuestStatus[] = [];
  const client = new GuestGameClient({
    versions,
    name: '  Ana  ',
    deck,
    onStatus: (s) => statuses.push(s),
  });
  return { client, statuses };
}

/** Seat 0 is the host's page, seat 1 the guest, seat 2 an AI. Hidden test decks, so no card data is needed. */
const OPTIONS: NewGameOptions = {
  seed: 7,
  humanDeck: 'white-knights',
  aiDeck: 'swamp-forest',
  hostName: 'Bea',
  ai: 'casual',
  opponents: [{ deck: 'swamp-forest', human: { name: 'Ana' } }, { deck: 'swamp-forest' }],
};

function answer(d: PendingDecision | null): Action {
  switch (d?.kind) {
    case 'priority':
      return { kind: 'pass' };
    case 'mulligan':
      return { kind: 'keepHand' };
    case 'mulliganBottom':
    case 'discard':
      return { kind: 'chooseCards', objects: d.hand.slice(0, d.count) };
    case 'payMana':
      return { kind: 'payAuto' };
    case 'commanderZone':
      return { kind: 'moveToCommandZone' };
    case 'declareAttackers':
      return { kind: 'declareAttackers', attacks: [] };
    case 'declareBlockers':
      return { kind: 'declareBlockers', blocks: [] };
    default:
      return { kind: 'concede' };
  }
}

/** A host page with its game, a guest in the lobby with an accepted deck, and the game started with the guest at seat 1. */
async function table() {
  const game = new GameHost({ clock: () => 0 });
  let hostView: Snapshot | null = null;
  await game.setSnapshotListener((s) => {
    hostView = s;
  });
  const host = session();
  const { client, statuses } = guestClient();
  const guestSnaps: Snapshot[] = [];
  await client.setSnapshotListener((s) => guestSnaps.push(s));
  const pair = linkPair();
  host.attach('peer-ana-0000000001', pair.host);
  client.attach(pair.guest);
  await until(() => host.guests()[0]?.deck === 'Swamp Forest', 'the deck');
  client.setReady(true);
  await until(() => host.ready().length === 1, 'the ready');
  const started = await game.newGame(OPTIONS);
  hostView = started.snapshot;
  await host.seatGuests(game, new Map([['peer-ana-0000000001', 1]]), [
    { name: 'Bea', deck: 'White Knights', human: true },
    { name: 'Ana', deck: 'Swamp Forest', human: true },
    { name: 'AI', deck: 'Swamp Forest', human: false },
  ]);
  const guestGame = await client.gameStarted();
  return {
    game,
    host,
    client,
    statuses,
    guestGame,
    pair,
    guestSnaps,
    hostView: () => hostView as Snapshot | null,
    setHostView: (s: Snapshot) => {
      hostView = s;
    },
  };
}

describe('frames', () => {
  test('a message larger than a frame is cut into frames and read back whole', () => {
    const framer = new Framer();
    const deframer = new Deframer(1_000_000);
    const big = { text: 'x'.repeat(FRAME_BYTES * 2 + 10), n: 1 };
    const frames = framer.frames(big);
    expect(frames.length).toBe(3);
    const out = frames.map((f) => deframer.push(f));
    expect(out.slice(0, 2)).toEqual([undefined, undefined]);
    expect(out[2]).toEqual(big);
  });

  test('a message over the size limit, a frame out of order or an unreadable frame is refused', () => {
    const frames = new Framer().frames({ text: 'y'.repeat(FRAME_BYTES * 3) });
    expect(() => {
      const small = new Deframer(FRAME_BYTES * 2);
      for (const f of frames) small.push(f);
    }).toThrow('too big');
    const [first, , third] = frames;
    const reader = new Deframer(1_000_000);
    reader.push(first ?? '');
    expect(() => reader.push(third ?? '')).toThrow('out of order');
    expect(() => new Deframer(100).push('no header')).toThrow('unreadable');
  });
});

describe('guest messages', () => {
  test('only well-formed messages are read; a hidden test deck is not a guest deck', () => {
    expect(
      parseGuestMessage({ type: 'act', seat: 1, seq: 0, action: { kind: 'pass' } }),
    ).toBeNull();
    expect(parseGuestMessage({ type: 'act', seat: 1, seq: 2, action: 'pass' })).toBeNull();
    expect(
      parseGuestMessage({ type: 'deck', deck: { name: 'x', hidden: 'swamp-forest' } }),
    ).toBeNull();
    expect(parseGuestMessage({ type: 'hello', versions: VERSIONS, name: 'A'.repeat(80) })).toEqual({
      type: 'hello',
      versions: VERSIONS,
      name: 'A'.repeat(24),
    });
    expect(parseGuestMessage({ type: 'launch-missiles' })).toBeNull();
  });
});

describe('joining', () => {
  test('a guest on another version is refused in plain words, and its channel closed', async () => {
    const host = session();
    const { client, statuses } = guestClient(DECK, { ...VERSIONS, engine: 69 });
    const pair = linkPair();
    host.attach('peer-old-00000000001', pair.host);
    client.attach(pair.guest);
    await until(() => statuses.some((s) => s.kind === 'refused'), 'the refusal');
    expect(statuses.at(-1)).toEqual({
      kind: 'refused',
      reason: expect.stringMatching(/different version.*reload the page/),
      code: 'version',
    });
    expect(client.wantsConnection).toBe(false);
    await until(() => host.guests().length === 0, 'the guest to leave');
    expect(pair.hostChannel.readyState).toBe('closed');
  });

  test('the host checks the deck: a refused one says why, an accepted one makes the guest ready', async () => {
    const host = session();
    const bad = guestClient(BAD_DECK);
    const pair = linkPair();
    host.attach('peer-bad-00000000001', pair.host);
    bad.client.attach(pair.guest);
    await until(() => bad.statuses.some((s) => s.kind === 'deck-refused'), 'the deck refusal');
    expect(bad.statuses.at(-1)).toEqual({ kind: 'deck-refused', reason: 'The deck has 98 cards.' });
    expect(host.ready()).toEqual([]);
    expect(host.guests()[0]).toMatchObject({ name: 'Ana', deckProblem: 'The deck has 98 cards.' });

    const good = guestClient();
    const again = linkPair();
    host.attach('peer-bad-00000000001', again.host);
    good.client.attach(again.guest);
    await until(() => {
      const last = good.statuses.at(-1);
      return last?.kind === 'lobby' && last.deck === 'ok';
    }, 'the deck');
    expect(good.statuses.at(-1)).toEqual({
      kind: 'lobby',
      hostName: 'Bea',
      deck: 'ok',
      ready: false,
    });
    expect(host.guests()[0]).toMatchObject({
      name: 'Ana',
      deck: 'Swamp Forest',
      connected: true,
      ready: false,
    });
  });

  test('ready: only with an accepted deck, the host is the truth, and a change or a drop clears it', async () => {
    const host = session();
    const { client, statuses } = guestClient();
    const pair = linkPair();
    host.attach('peer-ana-0000000001', pair.host);
    client.attach(pair.guest);
    // Before the deck is accepted a Ready is not counted.
    client.setReady(true);
    await until(() => host.guests()[0]?.deck === 'Swamp Forest', 'the deck');
    expect(host.guests()[0]?.ready).toBe(false);
    expect(host.ready()).toEqual([]);

    client.setReady(true);
    await until(() => host.ready().length === 1, 'the ready');
    expect(host.guests()[0]?.ready).toBe(true);
    await until(() => (statuses.at(-1) as { ready?: boolean }).ready === true, 'the answer');

    client.setReady(false);
    await until(() => host.ready().length === 0, 'not ready');
    expect(host.guests()[0]?.ready).toBe(false);

    // A new connection of the same guest starts not ready, and so does a guest who sends another deck.
    client.setReady(true);
    await until(() => host.ready().length === 1, 'the ready again');
    const changed = linkPair();
    host.attach('peer-ana-0000000001', changed.host);
    expect(host.guests()[0]?.ready).toBe(false);
    expect(host.ready()).toEqual([]);
    client.attach(changed.guest);
    await until(() => {
      const last = statuses.at(-1);
      return last?.kind === 'lobby' && last.deck === 'ok' && !last.ready;
    }, 'the lobby again, not ready');
    expect(host.ready()).toEqual([]);
  });

  test('a second guest at a table of one guest seat is refused: the table is full', async () => {
    const host = session();
    const first = guestClient();
    const a = linkPair();
    host.attach('peer-one-00000000001', a.host);
    first.client.attach(a.guest);
    const second = guestClient();
    const b = linkPair();
    host.attach('peer-two-00000000001', b.host);
    second.client.attach(b.guest);
    await until(() => second.statuses.some((s) => s.kind === 'refused'), 'the refusal');
    expect(second.statuses.at(-1)).toEqual({
      kind: 'refused',
      reason: 'The table is full.',
      code: 'full',
    });
  });
});

describe('playing over the channel', () => {
  test(
    'the guest gets its own seat and view; actions go through, a foreign-seat action is refused, a repeated seq is applied once',
    async () => {
      const t = await table();
      expect(t.guestGame.seat).toBe(1);
      expect(t.guestGame.started.snapshot.view.viewer).toBe(1);
      expect(t.guestGame.seats.map((s) => s.name)).toEqual(['Bea', 'Ana', 'AI']);
      // The host keeps its hand; then the guest is asked.
      const first = t.hostView()?.view.pending ?? null;
      t.setHostView(await t.game.act(answer(first)));
      await until(() => t.guestSnaps.length > 0, 'the push');
      const guestView = () => t.guestSnaps.at(-1)?.view ?? t.guestGame.started.snapshot.view;
      expect(guestView().pending?.seat).toBe(1);

      // A message that claims the host's seat, sent straight onto the channel: refused by the host's link.
      const raw = t.pair.guest;
      const refused = await new Promise<Snapshot>((resolve) => {
        const before = raw.onmessage;
        raw.onmessage = (m) => {
          const msg = m as { type: string; seq?: number; snapshot?: Snapshot };
          if (msg.type === 'answer' && msg.seq === 900) {
            raw.onmessage = before;
            resolve(msg.snapshot as Snapshot);
          } else before?.(m);
        };
        raw.send({ type: 'act', seat: 0, seq: 900, action: { kind: 'keepHand' } });
      });
      expect(refused.error).toBe('You can act only for your own seat.');

      // The guest keeps through its client: applied once.
      const kept = await t.client.act(answer(guestView().pending));
      expect(kept.error).toBeNull();
      const count = kept.actionCount;
      // The same seq again (an answer lost on the way): answered, not applied.
      const repeat = await new Promise<Snapshot>((resolve) => {
        const before = raw.onmessage;
        raw.onmessage = (m) => {
          const msg = m as { type: string; seq?: number; snapshot?: Snapshot };
          if (msg.type === 'answer' && msg.seq === 1) {
            raw.onmessage = before;
            resolve(msg.snapshot as Snapshot);
          } else before?.(m);
        };
        raw.send({ type: 'act', seat: 1, seq: 1, action: answer(guestView().pending) });
      });
      expect(repeat.error).toBeNull();
      expect(repeat.actionCount).toBe(count);
      // Snapshots larger than a frame did cross: the channel never carried a frame over the limit.
      expect(Math.max(...t.pair.hostChannel.sent.map((f) => f.length))).toBeLessThanOrEqual(
        FRAME_BYTES + 32,
      );
      expect(t.pair.hostChannel.sent.length).toBeGreaterThan(t.guestSnaps.length + 3);
    },
    GAME_TIMEOUT_MS,
  );

  test(
    'after a drop the guest comes back on a new channel, gets the whole game again, and its unanswered action is applied once',
    async () => {
      const t = await table();
      t.setHostView(await t.game.act(answer(t.hostView()?.view.pending ?? null)));
      await until(() => t.guestSnaps.length > 0, 'the push');
      const pending = t.guestSnaps.at(-1)?.view.pending ?? null;
      expect(pending?.seat).toBe(1);
      // The channel breaks; the guest's action waits for the next connection.
      t.pair.cut();
      await until(() => t.statuses.at(-1)?.kind === 'reconnecting', 'reconnecting');
      expect(t.host.guests()[0]).toMatchObject({ connected: false, seat: 1 });
      const acted = t.client.act(answer(pending));
      // The host's page hears the guest is away.
      const away = t.hostView()?.players?.find((p) => p.seat === 1);
      expect(away?.away).toBe(true);

      const again = linkPair();
      t.host.attach('peer-ana-0000000001', again.host);
      t.client.attach(again.guest);
      const reply = await acted;
      expect(reply.error).toBeNull();
      expect(t.statuses.at(-1)).toEqual({ kind: 'playing' });
      // The whole game again: a snapshot whose log replaces the page's.
      const reset = t.guestSnaps.find((s) => s.logReset !== null);
      expect(reset?.logReset?.length).toBeGreaterThan(0);
      // Applied once: the guest's keep is in the log one time.
      const lastReset = t.guestSnaps.findLastIndex((s) => s.logReset !== null);
      const log = [
        ...(t.guestSnaps[lastReset]?.logReset ?? []),
        ...t.guestSnaps.slice(lastReset + 1).flatMap((s) => s.log),
        ...reply.log,
      ];
      const keeps = log.filter((e) => e.action?.seat === 1 && /keep/i.test(e.text));
      expect(new Set(keeps.map((e) => e.action?.index)).size).toBe(1);
      expect(t.host.guests()[0]).toMatchObject({ connected: true, seat: 1 });
    },
    GAME_TIMEOUT_MS,
  );

  test('a guest who was not at the table is refused once the game has started', async () => {
    const t = await table();
    const late = guestClient();
    const pair = linkPair();
    t.host.attach('peer-late-0000000001', pair.host);
    late.client.attach(pair.guest);
    await until(() => late.statuses.some((s) => s.kind === 'refused'), 'the refusal');
    expect(late.statuses.at(-1)).toEqual({
      kind: 'refused',
      reason: 'This game has already started.',
      code: 'started',
    });
  });
});
