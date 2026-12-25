// "Players can't search libraries. Any player may pay {2} for that player to ignore this effect until end of turn." (`cantSearchLibraries`, Leonin Arbiter): a static rule and
// the special action that ignores it (CR 116.2d, 116.1, 101.2); a locked player's searches find nothing but their library is still shuffled where the effect says so (CR 701.23,
// 701.24), and a "may search" is not offered. Cards are SYNTHETIC, defined here.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import type { Effect } from '../src/index';
import { validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

type SearchEffect = Extract<Effect, { kind: 'search' }>;

const ARBITER = 'SYNTHETIC Arbiter';
const ORB = 'SYNTHETIC Orb'; // the lock with no way to ignore it
const TUTOR = 'SYNTHETIC Tutor';
const MAY = 'SYNTHETIC May Tutor';
const EACH = 'SYNTHETIC Each Tutor';
const BOTH = 'SYNTHETIC Deep Tutor';
const BEARS = 'Grizzly Bears';

const search = (extra: Partial<SearchEffect> = {}): Effect => ({
  kind: 'search',
  player: { kind: 'you' },
  filter: {},
  max: 1,
  destinations: [{ zone: 'hand', count: 1 }],
  reveal: false,
  shuffle: true,
  ...extra,
});

const instant = (name: string, effect: Effect) =>
  singleFace({
    name,
    manaCost: ['1'],
    types: ['instant'],
    colors: [],
    colorIdentity: [],
    oracleText: 'test',
    spell: { effect },
  });

const lockCard = (name: string, ignore: boolean) =>
  singleFace({
    name,
    manaCost: ['1', 'W'],
    types: ['creature'],
    colors: ['W'],
    colorIdentity: ['W'],
    power: 2,
    toughness: 2,
    oracleText: 'test',
    abilities: [
      {
        kind: 'static',
        static: {
          kind: 'cantSearchLibraries',
          ...(ignore ? { ignore: [{ kind: 'mana', symbols: ['2'] }] } : {}),
        },
      },
    ],
  });

const CARDS = [
  lockCard(ARBITER, true),
  lockCard(ORB, false),
  instant(TUTOR, search()),
  instant(MAY, search({ optional: true })),
  instant(EACH, search({ player: { kind: 'eachPlayer' } })),
  instant(BOTH, search({ zones: ['library', 'graveyard'], shuffle: false })),
];

const LIBRARY = ['Plains', 'Island', 'Forest', BEARS];
const LANDS = ['Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain'];

/** Three seats. Seat 0 has the tutors and five lands; seat 1 has `locks`; seat 2 has lands and a tutor. */
function table(locks: readonly string[] = [ARBITER], lands = LANDS) {
  let builder = scenario({ seats: 3 });
  for (const card of CARDS) builder = builder.define(card);
  return builder
    .seat(0)
    .library(...LIBRARY)
    .graveyard(BEARS)
    .hand(TUTOR, MAY, EACH, BOTH)
    .battlefield(...lands)
    .seat(1)
    .library(...LIBRARY)
    .battlefield(...locks)
    .seat(2)
    .library(...LIBRARY)
    .hand(TUTOR)
    .battlefield(...LANDS)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
}

const lockId = (g: ScenarioGame, n = 0): string => {
  const found = g.find({ name: ARBITER, zone: 'battlefield' })[n];
  if (found === undefined) throw new Error('no Arbiter');
  return found.id;
};

const options = (g: ScenarioGame) => {
  const d = g.state.pending;
  return d?.kind === 'priority' ? d.options.filter((o) => o.kind === 'ignoreSearchLock') : [];
};

function pay(g: ScenarioGame, seat: 0 | 1 | 2, n = 0): void {
  g.act(seat).choose({ kind: 'ignoreSearchLock', object: lockId(g, n) as never });
  g.act(seat).choose({ kind: 'payAuto' });
}

describe('the cards are valid', () => {
  test('validate', () => {
    for (const card of CARDS) expect(validateCard(card)).toEqual([]);
  });
});

describe('a player who has not paid cannot search', () => {
  test('a mandatory search finds nothing and the library is still shuffled', () => {
    const g = table();
    const mark = g.mark();
    g.act(0).cast(TUTOR, { pay: true });
    g.passAll();
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.noEvent({ kind: 'librarySearched' }, { since: mark });
    g.expect.eventLog([{ kind: 'libraryShuffled', seat: 0 }], { since: mark });
    g.expect.librarySize(0, 4);
    g.expect.invariants();
  });

  test('a "may search" is not offered and nothing is shuffled', () => {
    const g = table();
    const mark = g.mark();
    g.act(0).cast(MAY, { pay: true });
    g.passAll();
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.noEvent({ kind: 'libraryShuffled' }, { since: mark });
  });

  test('a search of the library and the graveyard looks in the graveyard only', () => {
    const g = table();
    const mark = g.mark();
    g.act(0).cast(BOTH, { pay: true });
    g.passAll();
    const d = g.state.pending;
    expect(d?.kind === 'chooseCards' ? d.legal.length : 0).toBe(1);
    g.act(0).chooseCards({ name: BEARS, zone: 'graveyard', seat: 0 });
    g.expect.noEvent({ kind: 'librarySearched' }, { since: mark });
    g.expect.handSize(0, 4);
    g.expect.librarySize(0, 4);
  });

  test('a lock with no way to ignore it offers no special action', () => {
    const g = table([ORB]);
    expect(options(g)).toEqual([]);
  });
});

describe('the special action (CR 116.2d)', () => {
  test('paying {2} lets that player search until end of turn, without the stack', () => {
    const g = table();
    expect(options(g)).toHaveLength(1);
    pay(g, 0);
    expect(g.state.stack).toEqual([]);
    expect(g.state.pending).toMatchObject({ kind: 'priority', seat: 0 });
    expect(options(g)).toEqual([]);
    g.expect.eventLog([{ kind: 'searchLockIgnored', seat: 0 }]);
    g.act(0).cast(TUTOR, { pay: true });
    g.passAll();
    g.act(0).chooseCards({ name: 'Forest', zone: 'library', seat: 0 });
    g.expect.librarySize(0, 3);
    g.expect.invariants();
  });

  test('any player may pay, and it helps only the player who paid', () => {
    const g = table();
    pay(g, 0);
    g.act(0).pass();
    g.act(1).pass();
    expect(g.state.pending).toMatchObject({ seat: 2 });
    expect(options(g)).toHaveLength(1);
    const mark = g.mark();
    g.act(2).cast(TUTOR, { pay: true });
    g.passAll();
    g.expect.noEvent({ kind: 'librarySearched' }, { since: mark });
  });

  test('it may be paid while a search is on the stack, and the search then works', () => {
    const g = table();
    g.act(0).cast(TUTOR, { pay: true });
    expect(options(g)).toHaveLength(1);
    pay(g, 0);
    g.passAll();
    expect(g.state.pending?.kind).toBe('chooseCards');
  });

  test('the controller of the permanent must pay too', () => {
    const g = table();
    g.act(0).pass();
    expect(g.state.pending).toMatchObject({ seat: 1 });
    // Seat 1 has no mana here, so no action is offered.
    expect(options(g)).toEqual([]);
  });

  test('each of two locks must be paid', () => {
    const g = table([ARBITER, ARBITER], [...LANDS, 'Mountain']);
    expect(options(g)).toHaveLength(2);
    pay(g, 0, 0);
    const mark = g.mark();
    g.act(0).cast(TUTOR, { pay: true });
    g.passAll();
    g.expect.noEvent({ kind: 'librarySearched' }, { since: mark });
    pay(g, 0, 1);
    g.act(0).cast(MAY, { pay: true });
    g.passAll();
    expect(g.state.pending?.kind).toBe('confirmOptional');
  });

  test('cancelling the payment pays nothing and leaves the lock', () => {
    const g = table();
    g.act(0).choose({ kind: 'ignoreSearchLock', object: lockId(g) as never });
    g.act(0).choose({ kind: 'cancel' });
    expect(options(g)).toHaveLength(1);
    expect(g.state.turnLog.searchLockIgnored).toBeUndefined();
    expect(g.find({ name: 'Mountain', zone: 'battlefield' }).every((m) => !m.tapped)).toBe(true);
  });

  test('without the mana it is not offered', () => {
    const g = table([ARBITER], ['Mountain']);
    expect(options(g)).toEqual([]);
  });

  test('it ends at end of turn', () => {
    const g = table();
    pay(g, 0);
    g.advanceTo('upkeep', { turn: 'next' });
    expect(g.state.turnLog.searchLockIgnored ?? []).toEqual([]);
  });
});

describe('CR 514.2 (Cleanup Step): the payment ends before any priority in cleanup', () => {
  test('a player with priority in cleanup is locked again', () => {
    const commander = 'Isamaru, Hound of Konda';
    const g = scenario({ seats: 3 })
      .define(lockCard(ARBITER, true))
      .seat(0)
      .hand(commander, { commander: true, label: 'cmd' })
      .hand('Forest', { count: 8 })
      .battlefield(...LANDS)
      .library(...LIBRARY)
      .seat(1)
      .battlefield(ARBITER)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('end', { active: 0, turn: 3 })
      .build();
    pay(g, 0);
    expect(g.state.turnLog.searchLockIgnored).toHaveLength(1);
    g.passAll();
    g.act(0).chooseCards('cmd', 'Forest[0]');
    g.act(0).sendToCommandZone();
    g.expect.step('cleanup', { active: 0, turn: 3 });
    g.expect.pending('priority', 0);
    expect(g.state.turnLog.searchLockIgnored).toBeUndefined();
    expect(options(g)).toHaveLength(1);
  });
});

describe('a search by every player', () => {
  test('only the players who paid find a card; all shuffle', () => {
    const g = table();
    pay(g, 0);
    const mark = g.mark();
    g.act(0).cast(EACH, { pay: true });
    g.passAll();
    const d = g.state.pending;
    expect(d).toMatchObject({ kind: 'chooseCards', seat: 0 });
    g.act(0).chooseCards({ name: 'Forest', zone: 'library', seat: 0 });
    g.expect.eventLog([{ kind: 'librarySearched', seat: 0, found: 1 }], { since: mark });
    expect(g.eventsSince(mark).filter((e) => e.kind === 'librarySearched')).toHaveLength(1);
    expect(g.eventsSince(mark).filter((e) => e.kind === 'libraryShuffled')).toHaveLength(3);
    g.expect.invariants();
  });
});
