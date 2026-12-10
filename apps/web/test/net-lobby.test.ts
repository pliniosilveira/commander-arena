/**
 * The lobby of a multiplayer table (issue 753 step 3) with no network: the host's `HostSession` and guests' `GuestGameClient`s speak
 * through pairs of fake data channels (framed, as on a real channel). What every page sees of each seat (joining, connected, away,
 * left; the route and the ping), the host removing a guest and a guest leaving, and the rematch: back to the lobby after a game with
 * the same guest connected, then a second game in another seat order (an AI before the guest), on a real `GameHost`.
 */
import type { ReplayDeck } from '@commander-arena/cards';
import type { Action, PendingDecision } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { GameHost } from '../src/game/host';
import type { NewGameOptions, Snapshot } from '../src/game/protocol';
import { GuestGameClient, type GuestStatus } from '../src/net/guest-client';
import { HostSession } from '../src/net/host-session';
import { type DataChannelLike, framedLink, type Link } from '../src/net/link';
import { type LobbyAi, lobbyOf } from '../src/net/lobby';
import {
  MAX_GUEST_MESSAGE_CHARS,
  MAX_HOST_MESSAGE_CHARS,
  parseGuestMessage,
  type Versions,
} from '../src/net/wire';

/** Game-playing tests: CI runs four to five times slower than a laptop. */
const GAME_TIMEOUT_MS = 120_000;
const VERSIONS: Versions = { build: 'abc1234', engine: 70, parser: 80 };
// SYNTHETIC: made-up deck records; the host's `prepareDeck` below does not read their lists.
const DECK: ReplayDeck = { name: 'Swamp Forest', decklist: '1 Synthetic Card' };
const OTHER: ReplayDeck = { name: 'White Knights', decklist: '1 Synthetic Knight' };
const ANA = 'peer-ana-0000000001';
const BO = 'peer-bo-00000000002';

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

function linkPair(): { host: Link; guest: Link; cut: () => void; sent: unknown[] } {
  const a = new FakeChannel();
  const b = new FakeChannel();
  a.other = b;
  b.other = a;
  const host = framedLink(a, MAX_GUEST_MESSAGE_CHARS);
  const guest = framedLink(b, MAX_HOST_MESSAGE_CHARS);
  // Every message the guest sends, as the host reads it.
  const sent: unknown[] = [];
  const send = guest.send.bind(guest);
  guest.send = (message) => {
    sent.push(parseGuestMessage(message));
    send(message);
  };
  return { host, guest, cut: () => a.close(), sent };
}

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

async function until(check: () => boolean, what: string): Promise<void> {
  for (let i = 0; i < 500; i += 1) {
    if (check()) return;
    await settle();
  }
  throw new Error(`timed out waiting for ${what}`);
}

function session(maxGuests = 3) {
  return new HostSession({
    versions: VERSIONS,
    hostName: 'Bea',
    maxGuests,
    prepareDeck: async () => ({ ok: true, deck: { cards: [], commanders: [] } }),
  });
}

function guestClient(name: string, now?: () => number) {
  const statuses: GuestStatus[] = [];
  const client = new GuestGameClient({
    versions: VERSIONS,
    name,
    deck: DECK,
    onStatus: (s) => statuses.push(s),
    ...(now === undefined ? {} : { now }),
  });
  return { client, statuses };
}

/** A guest at the table with an accepted deck. */
async function seated(host: HostSession, peer: string, name: string, now?: () => number) {
  const g = guestClient(name, now);
  const pair = linkPair();
  host.attach(peer, pair.host);
  g.client.attach(pair.guest);
  await until(
    () => host.guests().find((x) => x.name === name)?.deck === 'Swamp Forest',
    'the deck',
  );
  return { ...g, pair };
}

const lobbyFor =
  (host: HostSession, ais: readonly LobbyAi[] = [], order: string[] = []) =>
  (you: string | null) =>
    lobbyOf({ hostName: 'Bea', hostDeck: 'Abzan Armor', guests: host.guests(), ais, order }, you);

describe('what the lobby shows of each guest', () => {
  test('joining from its socket, connected after hello, away after a drop, left once its page is closed', async () => {
    const host = session();
    host.socketJoined(ANA);
    expect(host.guests()).toMatchObject([{ key: 'g1', name: null, state: 'connecting' }]);
    const ana = await seated(host, ANA, 'Ana');
    expect(host.guests()[0]).toMatchObject({ key: 'g1', name: 'Ana', state: 'connected' });
    host.setPath(ANA, 'relay');
    expect(host.guests()[0]?.path).toBe('relay');

    ana.pair.cut();
    await until(() => host.guests()[0]?.state === 'away', 'away');
    // Before a game a dropped guest keeps its place (it tries again by itself), with its deck.
    expect(host.guests()[0]).toMatchObject({ deck: 'Swamp Forest', path: null, ready: false });
    host.socketLeft(ANA);
    expect(host.guests()[0]?.state).toBe('left');
    // A page that closes before it ever connected leaves no trace.
    host.socketJoined(BO);
    host.socketLeft(BO);
    expect(host.guests().map((g) => g.key)).toEqual(['g1']);
  });

  test('each guest gets the lobby with its own seat marked, only when it changed', async () => {
    const host = session();
    const ana = await seated(host, ANA, 'Ana');
    const bo = await seated(host, BO, 'Bo');
    const ais: LobbyAi[] = [{ key: 'a1', id: 'ahoy', name: 'Ahoy Mateys' }];
    // The host sets the AI between the two friends.
    host.sendLobby(lobbyFor(host, ais, ['g1', 'a1', 'g2']));
    await until(() => ana.client.lobby !== null && bo.client.lobby !== null, 'the lobbies');
    const names = (seats: readonly { name: string; deck: string | null }[]) =>
      seats.map((s) => (s.name === 'AI' ? `${s.deck} (AI)` : s.name));
    expect(names(ana.client.lobby?.seats ?? [])).toEqual(['Bea', 'Ana', 'Ahoy Mateys (AI)', 'Bo']);
    expect(ana.client.lobby?.seats.find((s) => s.you)?.name).toBe('Ana');
    expect(bo.client.lobby?.seats.find((s) => s.you)?.name).toBe('Bo');
    // Peer ids never reach another page: a guest could take a seat with one.
    expect(JSON.stringify(ana.client.lobby)).not.toContain(BO);
    // Nothing changed: nothing is sent again.
    const before = ana.client.lobby;
    host.sendLobby(lobbyFor(host, ais, ['g1', 'a1', 'g2']));
    await settle();
    expect(ana.client.lobby).toBe(before);
  });

  test('the guest measures its round trip and the host shows it', async () => {
    let clock = 1000;
    const host = session();
    const ana = await seated(host, ANA, 'Ana', () => clock);
    ana.client.ping(clock);
    clock += 42;
    await until(() => ana.client.rtt === 42, 'the round trip');
    ana.client.ping(clock);
    await until(() => host.guests()[0]?.ping === 42, 'the host to know');
  });
});

describe('removing and leaving', () => {
  test('the host removes a guest: told in plain words, gone from the list, and refused if it comes back', async () => {
    const host = session();
    const ana = await seated(host, ANA, 'Ana');
    expect(host.remove('g1')).toBe(true);
    await until(() => ana.statuses.some((s) => s.kind === 'refused'), 'the refusal');
    expect(ana.statuses.at(-1)).toMatchObject({ kind: 'refused', code: 'removed' });
    expect(ana.client.wantsConnection).toBe(false);
    expect(host.guests()).toEqual([]);
    // The same page again (a reload keeps its peer id): refused at once, and no place in the list.
    host.socketJoined(ANA);
    const again = guestClient('Ana');
    const pair = linkPair();
    host.attach(ANA, pair.host);
    again.client.attach(pair.guest);
    await until(() => again.statuses.some((s) => s.kind === 'refused'), 'the second refusal');
    expect(again.statuses.at(-1)).toMatchObject({ code: 'removed' });
    expect(host.guests()).toEqual([]);
  });

  test('a guest who leaves shows as left and frees its place; joining again brings it back', async () => {
    const host = session(1);
    const ana = await seated(host, ANA, 'Ana');
    ana.client.leave();
    await until(() => host.guests()[0]?.state === 'left', 'left');
    expect(ana.pair.sent.at(-1)).toEqual({ type: 'leave' });
    expect(ana.client.wantsConnection).toBe(false);
    // Its place is free: another friend fits at a table of one guest seat.
    const bo = await seated(host, BO, 'Bo');
    expect(bo.statuses.some((s) => s.kind === 'refused')).toBe(false);
    // Ana comes back on a new channel (the join page's "Join again").
    host.remove('g2');
    ana.client.reopen();
    const pair = linkPair();
    host.attach(ANA, pair.host);
    ana.client.attach(pair.guest);
    await until(() => host.guests().find((g) => g.key === 'g1')?.state === 'connected', 'back');
  });
});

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

const SEATS_FIRST = [
  { name: 'Bea', deck: 'White Knights', human: true },
  { name: 'Ana', deck: 'Swamp Forest', human: true },
  { name: 'AI', deck: 'Swamp Forest', human: false },
];
/** Hidden test decks, so no card data is needed. */
const FIRST: NewGameOptions = {
  seed: 7,
  humanDeck: 'white-knights',
  aiDeck: 'swamp-forest',
  hostName: 'Bea',
  ai: 'casual',
  opponents: [{ deck: 'swamp-forest', human: { name: 'Ana' } }, { deck: 'swamp-forest' }],
};
/** The rematch: the host moved the AI before Ana, who now plays seat 2. */
const SECOND: NewGameOptions = {
  ...FIRST,
  seed: 8,
  opponents: [{ deck: 'swamp-forest' }, { deck: 'swamp-forest', human: { name: 'Ana' } }],
};

describe('the rematch', () => {
  test(
    'after a game the host goes back to the lobby with the guest connected; the next game seats it in the new order',
    async () => {
      const game = new GameHost({ clock: () => 0 });
      let hostView: Snapshot | null = null;
      await game.setSnapshotListener((s) => {
        hostView = s;
      });
      const host = session();
      const ana = await seated(host, ANA, 'Ana');
      const games: number[] = [];
      ana.client.onGame((g) => games.push(g.seat));
      ana.client.setReady(true);
      await until(() => host.ready().length === 1, 'ready');
      hostView = (await game.newGame(FIRST)).snapshot;
      await host.seatGuests(game, new Map([[ANA, 1]]), SEATS_FIRST);
      await until(() => games.length === 1, 'the first game');
      expect(ana.client.inGame).toBe(true);
      // The host keeps its hand; the guest's page has a game to play.
      hostView = await game.act(answer((hostView as Snapshot | null)?.view.pending ?? null));

      // Removing a guest during a game is refused: the seat is theirs until the game ends.
      expect(host.remove('g1')).toBe(false);
      host.backToLobby();
      await until(() => !ana.client.inGame, 'the guest back in the lobby');
      expect(ana.statuses.at(-1)).toEqual({
        kind: 'lobby',
        hostName: 'Bea',
        deck: 'ok',
        ready: false,
      });
      expect(host.guests()[0]).toMatchObject({ state: 'connected', seat: null, ready: false });
      expect(host.ready()).toEqual([]);
      // A new deck in the lobby is checked again; then Ready again.
      ana.client.changeDeck(OTHER);
      await until(() => host.guests()[0]?.deck === 'White Knights', 'the new deck');
      ana.client.setReady(true);
      await until(() => host.ready().length === 1, 'ready again');

      hostView = (await game.newGame(SECOND)).snapshot;
      await host.seatGuests(game, new Map([[ANA, 2]]), [
        SEATS_FIRST[0] as (typeof SEATS_FIRST)[number],
        { name: 'AI', deck: 'Swamp Forest', human: false },
        { name: 'Ana', deck: 'White Knights', human: true },
      ]);
      await until(() => games.length === 2, 'the second game');
      expect(games).toEqual([1, 2]);
      const second = await ana.client.gameStarted();
      expect(second.started.snapshot.view.viewer).toBe(2);
      // The game reaches Ana's opening hand at seat 2 and her keep goes through.
      const snaps: Snapshot[] = [];
      await ana.client.setSnapshotListener((s) => snaps.push(s));
      for (let i = 0; i < 6; i += 1) {
        const pending = (hostView as Snapshot | null)?.view.pending ?? null;
        if (pending === null || pending.seat !== 0) break;
        hostView = await game.act(answer(pending));
      }
      const mine = () =>
        [second.started.snapshot, ...snaps].reverse().find((s) => s.view.pending?.seat === 2);
      await until(() => mine() !== undefined, 'Ana to be asked');
      const kept = await ana.client.act(answer(mine()?.view.pending ?? null));
      expect(kept.error).toBeNull();
    },
    GAME_TIMEOUT_MS,
  );

  test(
    'a guest away while the host went back to the lobby learns it on its next hello',
    async () => {
      const game = new GameHost({ clock: () => 0 });
      const host = session();
      const ana = await seated(host, ANA, 'Ana');
      ana.client.setReady(true);
      await until(() => host.ready().length === 1, 'ready');
      await game.newGame(FIRST);
      await host.seatGuests(game, new Map([[ANA, 1]]), SEATS_FIRST);
      await until(() => ana.client.inGame, 'the game');
      ana.pair.cut();
      await until(() => ana.statuses.at(-1)?.kind === 'reconnecting', 'reconnecting');
      host.backToLobby();
      const pair = linkPair();
      host.attach(ANA, pair.host);
      ana.client.attach(pair.guest);
      await until(() => !ana.client.inGame, 'back in the lobby');
      await until(() => ana.statuses.at(-1)?.kind === 'lobby', 'the lobby');
    },
    GAME_TIMEOUT_MS,
  );
});
