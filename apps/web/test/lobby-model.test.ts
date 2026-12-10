// The lobby of a multiplayer table as plain data (net/lobby.ts, issue 753 step 3): the turn order the host sets, the seats every
// page shows, and the words of the join page for each state and each problem (ui/screens/join-model.ts), and when a page offers
// the share sheet (ui/screens/InviteShare.tsx).
// SYNTHETIC: names and decks are made up.
import { describe, expect, test } from 'vitest';
import type { GuestInfo } from '../src/net/host-session';
import { lobbyOf, moveKey, orderedKeys, seatKeys, shuffledKeys } from '../src/net/lobby';
import type { GuestView } from '../src/net/multiplayer';
import type { LobbySeat } from '../src/net/wire';
import { canShareLink } from '../src/ui/screens/InviteShare';
import { problemText, seatStateText, statusText } from '../src/ui/screens/join-model';

const guest = (key: string, name: string, patch: Partial<GuestInfo> = {}): GuestInfo => ({
  peer: `peer-${key}-000000000000`,
  key,
  name,
  deck: 'Swamp Forest',
  deckProblem: null,
  ready: false,
  connected: true,
  state: 'connected',
  path: 'direct',
  ping: 30,
  seat: null,
  ...patch,
});

describe('turn order', () => {
  test('the order the host set, without those gone, then newcomers in the order they came', () => {
    expect(orderedKeys(['a1', 'g2', 'g1'], ['g1', 'g2', 'a1'])).toEqual(['a1', 'g2', 'g1']);
    expect(orderedKeys(['a1', 'g9', 'g1'], ['g1', 'a1', 'g3'])).toEqual(['a1', 'g1', 'g3']);
    expect(orderedKeys([], ['g1', 'a1'])).toEqual(['g1', 'a1']);
  });

  test('a seat moves one place, never past either end', () => {
    expect(moveKey(['g1', 'a1', 'g2'], 'g1', 1)).toEqual(['a1', 'g1', 'g2']);
    expect(moveKey(['g1', 'a1', 'g2'], 'g2', -1)).toEqual(['g1', 'g2', 'a1']);
    expect(moveKey(['g1', 'a1'], 'g1', -1)).toEqual(['g1', 'a1']);
    expect(moveKey(['g1', 'a1'], 'a1', 1)).toEqual(['g1', 'a1']);
    expect(moveKey(['g1'], 'nobody', 1)).toEqual(['g1']);
  });

  test('a shuffle keeps every seat once', () => {
    const keys = ['g1', 'g2', 'a1'];
    let n = 0;
    const random = () => [0.1, 0.9, 0.5][n++ % 3] as number;
    const out = shuffledKeys(keys, random);
    expect([...out].sort()).toEqual([...keys].sort());
    expect(shuffledKeys([], Math.random)).toEqual([]);
  });
});

describe('the seats every page shows', () => {
  const input = {
    hostName: 'Bea',
    hostDeck: 'Abzan Armor',
    guests: [
      guest('g1', 'Ana', { ready: true }),
      guest('g2', 'Bo', { state: 'away', connected: false, path: null }),
      guest('g3', 'Cy', { state: 'left', connected: false }),
    ],
    ais: [{ key: 'a1', id: 'ahoy', name: 'Ahoy Mateys' }],
    order: ['a1', 'g1'],
  };

  test('the host first, then the connected friends and AIs in turn order; the rest apart', () => {
    const lobby = lobbyOf(input);
    expect(lobby.seats.map((s) => s.key)).toEqual(['host', 'a1', 'g1']);
    expect(lobby.seats[0]).toMatchObject({ kind: 'host', name: 'Bea', ready: true });
    expect(lobby.seats[1]).toMatchObject({ kind: 'ai', deck: 'Ahoy Mateys', ready: true });
    expect(lobby.others.map((s) => [s.name, s.state])).toEqual([
      ['Bo', 'away'],
      ['Cy', 'left'],
    ]);
    expect(seatKeys(lobby)).toEqual(['a1', 'g1']);
    // A host without a deck is not ready.
    expect(lobbyOf({ ...input, hostDeck: null }).seats[0]?.ready).toBe(false);
  });

  test('the guest a lobby is for sees their own seat marked, and nobody else’s', () => {
    const lobby = lobbyOf(input, 'g1');
    expect(lobby.seats.filter((s) => s.you).map((s) => s.name)).toEqual(['Ana']);
    expect(JSON.stringify(lobby)).not.toContain('peer-');
  });
});

const seat = (patch: Partial<LobbySeat>): LobbySeat => ({
  key: 'g1',
  kind: 'guest',
  name: 'Ana',
  deck: 'Swamp Forest',
  state: 'connected',
  path: null,
  ping: null,
  ready: false,
  ...patch,
});

describe('the words of the pages', () => {
  test('a seat’s state: joining, connected with its route and ping, reconnecting, left', () => {
    expect(seatStateText(seat({ state: 'connecting' }))).toBe('Joining…');
    expect(seatStateText(seat({ path: 'direct', ping: 42 }))).toBe('Connected · direct · 42 ms');
    expect(seatStateText(seat({ path: 'relay' }))).toBe('Connected · via relay');
    expect(seatStateText(seat({ state: 'away' }))).toBe('Reconnecting…');
    expect(seatStateText(seat({ state: 'left' }))).toBe('Left');
    expect(seatStateText(seat({ kind: 'host' }))).toBe('Host');
  });

  test('every problem says what happened and what to do', () => {
    const cases = [
      [{ kind: 'gone' }, 'home', /new link/],
      [{ kind: 'closed', code: 'host-closed' }, 'home', /new link/],
      [{ kind: 'closed', code: 'expired' }, 'home', /24 hours/],
      [{ kind: 'closed', code: 'host-gone' }, 'home', /10 minutes/],
      [{ kind: 'full' }, 'wait', /place frees up/],
      [{ kind: 'refused', code: 'version', reason: '' }, 'reload', /Reload this page/],
      [{ kind: 'refused', code: 'full', reason: '' }, 'reload', /make room/],
      [{ kind: 'refused', code: 'started', reason: '' }, 'reload', /back to the lobby/],
      [{ kind: 'refused', code: 'removed', reason: '' }, 'home', /took you off/],
      [{ kind: 'failed', relay: true }, 'retry', /relay server got through/],
      [{ kind: 'failed', relay: false }, 'retry', /not available right now/],
    ] as const;
    for (const [problem, action, body] of cases) {
      const text = problemText(problem);
      expect(text.action, JSON.stringify(problem)).toBe(action);
      expect(text.body).toMatch(body);
      expect(text.title.length).toBeGreaterThan(5);
    }
  });

  test('the status line: waiting for the host, ready, and a game the host ended early', () => {
    const view = (patch: Partial<GuestView>): GuestView => ({
      status: { kind: 'idle' },
      hostOnline: true,
      check: null,
      problem: null,
      lobby: null,
      ping: null,
      endedEarly: false,
      ...patch,
    });
    expect(statusText(view({ status: { kind: 'connecting' }, hostOnline: false }))).toMatch(
      /host is not at the table/,
    );
    const lobby = { kind: 'lobby', hostName: 'Bea', deck: 'ok', ready: true } as const;
    expect(statusText(view({ status: lobby }))).toBe(
      'You are ready. Waiting for Bea to start the game…',
    );
    expect(statusText(view({ status: { ...lobby, ready: false }, endedEarly: true }))).toBe(
      'The host ended the game. Joined Bea’s table. Press Ready when you are set.',
    );
  });

  test('the share button only where the browser can share a link', () => {
    const url = 'https://example.invalid/?join=x';
    expect(canShareLink(undefined, url)).toBe(false);
    expect(canShareLink({}, url)).toBe(false);
    expect(canShareLink({ share: async () => undefined }, url)).toBe(true);
    expect(canShareLink({ share: async () => undefined, canShare: () => false }, url)).toBe(false);
  });
});
