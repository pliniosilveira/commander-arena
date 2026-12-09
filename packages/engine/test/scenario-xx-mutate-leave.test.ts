// A merged permanent leaves the battlefield (CR 730.3): one permanent leaves and each of its components is put into the appropriate zone as an object of its own (CR 400.7). "Whenever a
// creature dies" triggers once (CR 730.3), the owner arranges the cards that go to a graveyard or a library and the player who exiles it orders the cards in exile (CR 730.3a, 730.3b), an
// effect that can find the new object finds all of them (CR 730.3c), and a token component ceases to exist (CR 704.5d). Cards are SYNTHETIC (src/cards/fixtures/synthetic-mutate.ts,
// synthetic-meld.ts for the instants and the watcher) except the real filler cards.
import { describe, expect, test } from 'vitest';
import { checkInvariants } from '../src/index';
import { checkStateBasedActions } from '../src/rules/sba';
import { moveObject } from '../src/rules/zones';
import { scenario } from '../src/testing/index';
import { settle } from './meld-helpers';

const DRAKE = 'SYNTHETIC Mutate Drake'; // 4/4 flying, whenever it mutates draw
const WOLF = 'SYNTHETIC Mutate Wolf'; // 2/2 trample, dies: gain 3
const BEARS = 'Grizzly Bears';
const WATCHER = 'SYNTHETIC Meld Watcher'; // a creature dies +1 life, leaves the battlefield +10, a creature enters +100
const EXILE = 'SYNTHETIC Meld Exile';
const TUCK = 'SYNTHETIC Meld Tuck';

/** The Wolf over the Bears: two components. */
const build = (...hand: string[]) =>
  scenario()
    .seat(0)
    .battlefield(WOLF, { label: 'wolf', merged: ['bears'], counters: { '+1/+1': 1 }, damage: 2 })
    .battlefield(BEARS, { label: 'bears' })
    .battlefield(WATCHER)
    .battlefield('Swamp', 'Swamp', 'Swamp', 'Plains', 'Island', 'Island')
    .hand(...hand)
    .library('Island', { count: 6 })
    .seat(1)
    .library('Island', { count: 6 })
    .build();

/** The Drake over the Wolf over the Bears: three components. */
const buildThree = (...hand: string[]) =>
  scenario()
    .seat(0)
    .battlefield(DRAKE, { label: 'drake', merged: ['wolf', 'bears'] })
    .battlefield(WOLF, { label: 'wolf' })
    .battlefield(BEARS, { label: 'bears' })
    .battlefield('Swamp', 'Swamp', 'Swamp', 'Plains', 'Island', 'Island')
    .hand(...hand)
    .library('Island', { count: 6 })
    .seat(1)
    .library('Island', { count: 6 })
    .build();

const namesOf = (g: ReturnType<typeof build>, ids: readonly string[]): string[] =>
  ids.map((id) => {
    const card = g.state.objects[id as never]?.card;
    return card === null || card === undefined
      ? '(token)'
      : (g.state.definitions[g.state.cards[card]?.definition ?? -1]?.name ?? '');
  });

describe('the placement of a merged permanent in a scenario', () => {
  test('it is one object with the top component as its card, and the lower component is not an object of its own', () => {
    const g = build();
    const wolf = g.object('wolf');
    expect(wolf.merged).toHaveLength(2);
    // Wolf, Watcher and the lands: the Bears are no object of their own.
    expect(
      g.state.battlefield.filter((id) => g.state.objects[id]?.card === wolf.merged?.[1]?.card),
    ).toEqual([]);
    expect(checkInvariants(g.state)).toEqual([]);
  });
});

describe('it dies (CR 700.4, 730.3)', () => {
  test('one permanent dies once, and every component card is in the graveyard as a card of its own', () => {
    const g = build('Murder');
    const mark = g.mark();
    const life = g.state.seats[0]?.life ?? 0;
    g.act(0).cast('Murder', { targets: ['wolf'], pay: true });
    g.passAll();
    // The order of the two cards (CR 730.3a) is asked; the default one keeps the cards where they were put.
    g.expect.pending('chooseOption', 0);
    g.act(0).chooseOption(WOLF);
    settle(g);
    const events = g.eventsSince(mark);
    // "Whenever a creature dies": the watcher once, the Wolf's own "when this dies, gain 3" once, "leaves the battlefield" once: 1 + 3 + 10.
    expect(g.state.seats[0]?.life).toBe(life + 1 + 3 + 10);
    expect(events.filter((e) => e.kind === 'died')).toHaveLength(1);
    const toYard = events.filter((e) => e.kind === 'zoneChanged' && e.toZone === 'graveyard');
    // Murder and the two cards; the second card's event is flagged, so a trigger about permanents does not count it twice.
    expect(toYard).toHaveLength(3);
    expect(toYard.filter((e) => e.kind === 'zoneChanged' && e.component === true)).toHaveLength(1);
    g.expect.zone(WOLF, 'graveyard', { seat: 0 });
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    // New objects: no counters, no damage (CR 400.7).
    for (const o of g.state.seats[0]?.graveyard
      .map((id) => g.state.objects[id])
      .filter((o) => o !== undefined) ?? []) {
      expect(o.counters).toEqual({});
      expect(o.damage).toBe(0);
      expect(o.merged).toBeUndefined();
    }
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('the owner chooses the order: the answer is the card that goes on top of the graveyard (CR 730.3a)', () => {
    for (const [top, below] of [
      [WOLF, BEARS],
      [BEARS, WOLF],
    ] as const) {
      const g = build('Murder');
      g.act(0).cast('Murder', { targets: ['wolf'], pay: true });
      g.passAll();
      const d = g.state.pending;
      expect(d?.kind === 'chooseOption' && d.purpose).toBe('meldOrder');
      expect(d?.kind === 'chooseOption' && [...d.options].sort()).toEqual([BEARS, WOLF].sort());
      g.act(0).chooseOption(top);
      settle(g);
      const yard = namesOf(g, g.state.seats[0]?.graveyard ?? []);
      // The top of a graveyard is its last card.
      expect(yard.indexOf(top)).toBeGreaterThan(yard.indexOf(below));
      expect(Math.abs(yard.indexOf(top) - yard.indexOf(below))).toBe(1);
    }
  });

  test('three components: the owner is asked twice, the first answer is the top card and the second the next', () => {
    const g = buildThree('Murder');
    g.act(0).cast('Murder', { targets: ['drake'], pay: true });
    g.passAll();
    const first = g.state.pending;
    expect(first?.kind === 'chooseOption' && first.options).toHaveLength(3);
    g.act(0).chooseOption(BEARS);
    const second = g.state.pending;
    expect(second?.kind === 'chooseOption' && second.purpose).toBe('meldOrder');
    expect(second?.kind === 'chooseOption' && second.options).toHaveLength(2);
    expect(second?.kind === 'chooseOption' && second.options).not.toContain(BEARS);
    g.act(0).chooseOption(DRAKE);
    settle(g);
    const yard = namesOf(g, g.state.seats[0]?.graveyard ?? []);
    const at = (name: string) => yard.indexOf(name);
    // From the top (last): Bears, Drake, Wolf.
    expect(at(BEARS)).toBeGreaterThan(at(DRAKE));
    expect(at(DRAKE)).toBeGreaterThan(at(WOLF));
    expect(at(BEARS) - at(WOLF)).toBe(2);
    expect(checkInvariants(g.state)).toEqual([]);
  });
});

describe('it is exiled or put into a library (CR 730.3, 730.3a, 730.3b)', () => {
  test('exiled: every component card is in exile, and the player who exiled it orders their timestamps', () => {
    const g = build(EXILE);
    g.act(0).cast(EXILE, { targets: ['wolf'], pay: true });
    g.passAll();
    g.expect.pending('chooseOption', 0);
    g.act(0).chooseOption(BEARS);
    settle(g);
    g.expect.zone(WOLF, 'exile');
    g.expect.zone(BEARS, 'exile');
    expect(g.object(BEARS).timestamp).toBeGreaterThan(g.object(WOLF).timestamp);
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('put on top of the library: both cards are on top, in the order the owner chose', () => {
    const g = build(TUCK);
    g.act(0).cast(TUCK, { targets: ['wolf'], pay: true });
    g.passAll();
    g.expect.pending('chooseOption', 0);
    g.act(0).chooseOption(BEARS);
    settle(g);
    const library = namesOf(g, g.state.seats[0]?.library ?? []);
    // The top of a library is its first card.
    expect(library.slice(0, 2)).toEqual([BEARS, WOLF]);
    g.expect.librarySize(0, 8);
  });

  test('returned to its owner hand: every component card is in the hand and no order is asked', () => {
    const g = build('Unsummon');
    g.act(0).cast('Unsummon', { targets: ['wolf'], pay: true });
    settle(g);
    g.expect.zone(WOLF, 'hand', { seat: 0 });
    g.expect.zone(BEARS, 'hand', { seat: 0 });
    expect(g.state.pending?.kind).toBe('priority');
    expect(checkInvariants(g.state)).toEqual([]);
  });
});

describe('an effect that finds the new object (CR 730.3c, 400.7)', () => {
  test('a flicker of a merged permanent returns every card, each a new object, and no merged permanent comes back', () => {
    const g = scenario()
      .seat(0)
      .hand('SYNTHETIC Delayed Flicker')
      .battlefield(WOLF, { label: 'wolf', merged: ['bears'] })
      .battlefield(BEARS, { label: 'bears' })
      .battlefield('Island', 'Island')
      .library('Island', { count: 6 })
      .seat(1)
      .library('Island', { count: 6 })
      .build();
    g.act(0).cast('SYNTHETIC Delayed Flicker', { targets: ['wolf'], pay: true });
    g.passAll();
    settle(g);
    g.expect.zone(WOLF, 'exile');
    g.expect.zone(BEARS, 'exile');
    g.advanceTo('end');
    settle(g);
    g.expect.zone(WOLF, 'battlefield', { seat: 0 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    expect(g.state.battlefield.some((id) => g.state.objects[id]?.merged !== undefined)).toBe(false);
    expect(checkInvariants(g.state)).toEqual([]);
  });
});

describe('a token component ceases to exist (CR 704.5d, 730.2d)', () => {
  test('a merged permanent with a token under a card: the token component is gone from the graveyard and only the card stays', () => {
    const g = build();
    const wolf = g.object('wolf');
    const token = {
      characteristics: {
        name: 'Soldier',
        manaCost: null,
        supertypes: [],
        types: ['creature' as const],
        subtypes: ['Soldier' as const],
        colors: [],
        power: 1,
        toughness: 1,
        loyalty: null,
        defense: null,
        oracleText: '',
      },
      abilities: [],
    };
    const top = wolf.merged?.[0];
    if (top === undefined) throw new Error('not merged');
    // The Wolf card over a token that was the permanent before: the permanent is a card, a token was its lowest component.
    const state = {
      ...g.state,
      objects: {
        ...g.state.objects,
        [wolf.id]: {
          ...wolf,
          merged: [top, { card: null, token, face: 0 }],
        },
      },
    };
    const moved = moveObject(state, { object: wolf.id, to: 'graveyard' });
    if (moved.kind !== 'done') throw new Error('the move needed a decision');
    // Two objects in the graveyard now, the card and the token; the second one's event is a component's.
    const yard = moved.state.seats[0]?.graveyard ?? [];
    expect(yard).toHaveLength(2);
    const after = checkStateBasedActions(moved.state).state;
    const left = after.seats[0]?.graveyard ?? [];
    // The token ceased to exist (CR 704.5d); the card stays.
    expect(left).toHaveLength(1);
    expect(after.objects[left[0] as never]?.card).toBe(wolf.card);
    expect(after.objects[left[0] as never]?.token).toBeNull();
  });
});
