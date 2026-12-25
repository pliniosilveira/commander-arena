// The engine pieces of the Power Hungry group B (SYNTHETIC cards, written as AST): the `ownShuffle` trigger ("a spell or ability causes its controller to shuffle their library",
// Widespread Panic), `putFromHandOnTop` by a named player, and `destroy` with `oneAtRandomWith` (Capricious Efreet, CR 608.2b, 701.8).
import { describe, expect, test } from 'vitest';
import { kw, singleFace } from '../src/cards/fixtures/helpers';
import {
  type CardDefinition,
  type Effect,
  type ObjectId,
  type TargetSpec,
  validateCard,
} from '../src/index';
import { scenario } from '../src/testing/index';

const sorcery = (name: string, effect: Effect, targets?: readonly TargetSpec[]): CardDefinition =>
  singleFace({
    name,
    manaCost: ['1', 'R'],
    types: ['sorcery'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText: '',
    spell: { effect, ...(targets === undefined ? {} : { targets }) },
  });

const PANIC = singleFace({
  name: 'SYNTHETIC Panic',
  manaCost: ['2', 'R'],
  types: ['enchantment'],
  colors: ['R'],
  colorIdentity: ['R'],
  oracleText: '',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'ownShuffle' },
      effect: { kind: 'putFromHandOnTop', count: 1, player: { kind: 'triggerPlayer' } },
    },
  ],
});
const SELF_SHUFFLE = sorcery('SYNTHETIC Self Shuffle', {
  kind: 'shuffle',
  player: { kind: 'you' },
});
const THEIR_SHUFFLE = sorcery(
  'SYNTHETIC Their Shuffle',
  { kind: 'shuffle', player: { kind: 'target', id: 't1' } },
  [{ id: 't1', what: { kind: 'player', filter: 'any' } }],
);

const MINE: TargetSpec = {
  id: 't1',
  what: { kind: 'object', filter: { types: ['creature'], controller: 'you' } },
};
const THEIRS: TargetSpec = {
  id: 't2',
  what: { kind: 'object', filter: { types: ['creature'], controller: 'opponent' } },
  min: 0,
  max: 2,
};
const ROULETTE = sorcery(
  'SYNTHETIC Roulette',
  {
    kind: 'destroy',
    objects: { kind: 'target', id: 't1' },
    oneAtRandomWith: [{ kind: 'target', id: 't2' }],
  },
  [MINE, THEIRS],
);
const BOLT = singleFace({
  name: 'SYNTHETIC Exile Instant',
  manaCost: ['1', 'R'],
  types: ['instant'],
  colors: ['R'],
  colorIdentity: ['R'],
  oracleText: '',
  spell: {
    effect: { kind: 'exile', objects: { kind: 'target', id: 't1' } },
    targets: [{ id: 't1', what: { kind: 'object', filter: { types: ['creature'] } } }],
  },
});
const STONE = singleFace({
  name: 'SYNTHETIC Stone',
  manaCost: ['1'],
  types: ['creature'],
  subtypes: ['Golem'],
  colors: [],
  colorIdentity: [],
  power: 1,
  toughness: 1,
  oracleText: '',
  abilities: [kw('indestructible')],
});

const LIBRARY = ['Island', 'Forest', 'Plains', 'Swamp', 'Island', 'Forest'] as const;
const table = () => {
  let s = scenario({ seats: 3 });
  for (const card of [PANIC, SELF_SHUFFLE, THEIR_SHUFFLE, ROULETTE, BOLT, STONE])
    s = s.define(card);
  for (const seat of [0, 1, 2] as const) s = s.seat(seat).library(...LIBRARY);
  return s;
};

test('the cards are valid', () => {
  for (const card of [PANIC, SELF_SHUFFLE, THEIR_SHUFFLE, ROULETTE, BOLT, STONE]) {
    expect(validateCard(card)).toEqual([]);
  }
});

describe('ownShuffle: a spell or ability makes its controller shuffle', () => {
  const start = () =>
    table()
      .seat(0)
      .battlefield(PANIC.name)
      .seat(1)
      .hand('Grizzly Bears')
      .seat(2)
      .hand(SELF_SHUFFLE.name, THEIR_SHUFFLE.name, 'Grizzly Bears')
      .pool({ R: 4 })
      .at('precombatMain', { active: 2 })
      .build();

  test('the player who shuffled, not the controller of the trigger, puts a card on top', () => {
    const g = start();
    g.act(2).cast(SELF_SHUFFLE.name).pay();
    g.passAll();
    g.act(2).chooseCards({ name: 'Grizzly Bears', zone: 'hand', seat: 2 });
    g.passAll();
    expect(g.state.seats[2]?.hand).toHaveLength(1);
    const top = g.state.seats[2]?.library[0];
    expect(top === undefined ? undefined : g.state.objects[top]?.card).toBeDefined();
    expect(g.state.seats[2]?.library).toHaveLength(LIBRARY.length + 1);
  });

  test('a shuffle another player’s spell causes does not trigger it', () => {
    const g = start();
    g.act(2)
      .cast(THEIR_SHUFFLE.name)
      .targets([{ player: 1 }])
      .pay();
    g.passAll();
    // Seat 1 has a card to put back, so a trigger would have asked it for one.
    expect(g.state.pending?.kind).toBe('priority');
    expect(g.state.seats[1]?.hand).toHaveLength(1);
    expect(g.state.seats[1]?.library).toHaveLength(LIBRARY.length);
    expect(g.state.seats[2]?.hand).toHaveLength(2);
    expect(g.state.stack).toHaveLength(0);
  });

  test('targeting yourself with it does trigger it', () => {
    const g = start();
    g.act(2)
      .cast(THEIR_SHUFFLE.name)
      .targets([{ player: 2 }])
      .pay();
    g.passAll();
    g.act(2).chooseCards({ name: 'Grizzly Bears', zone: 'hand', seat: 2 });
    expect(g.state.seats[2]?.library).toHaveLength(LIBRARY.length + 1);
  });
});

describe('destroy one of the targets at random', () => {
  const start = (seed: number) =>
    table()
      .seed(seed)
      .seat(0)
      .hand(ROULETTE.name, BOLT.name)
      .battlefield('Grizzly Bears', { label: 'mine' })
      .pool({ R: 4 })
      .seat(1)
      .battlefield('Grizzly Bears', { label: 'one' })
      .seat(2)
      .battlefield('Grizzly Bears', { label: 'two' })
      .at('precombatMain', { active: 0 })
      .build();

  const cast = (g: ReturnType<typeof start>) => {
    const ids = ['mine', 'one', 'two'].map((label) => g.id(label));
    g.act(0).cast(ROULETTE.name).targets(['mine', 'one', 'two']).pay();
    return ids;
  };
  const gone = (g: ReturnType<typeof start>, ids: readonly ObjectId[]) =>
    ids.flatMap((id, at) => (g.state.objects[id]?.zone === 'battlefield' ? [] : [at]));

  test('exactly one of the three is destroyed, and every one of them can be picked', () => {
    const picked = new Set<number>();
    for (let seed = 1; seed <= 24; seed += 1) {
      const g = start(seed);
      const ids = cast(g);
      g.passAll();
      const lost = gone(g, ids);
      expect(lost).toHaveLength(1);
      picked.add(lost[0] ?? -1);
    }
    expect([...picked].sort()).toEqual([0, 1, 2]);
  });

  test('a target that is no longer legal is left out: the pick is among the others (CR 608.2b)', () => {
    for (let seed = 1; seed <= 16; seed += 1) {
      const g = start(seed);
      const ids = cast(g);
      g.act(0).cast(BOLT.name).targets(['one']).pay();
      g.passAll();
      const lost = gone(g, ids);
      expect(lost).toContain(1);
      expect(lost).toHaveLength(2);
    }
  });

  test('an indestructible pick destroys nothing: no other one is taken instead', () => {
    const outcomes = new Set<number>();
    for (let seed = 1; seed <= 24; seed += 1) {
      const g = table()
        .seed(seed)
        .seat(0)
        .hand(ROULETTE.name)
        .battlefield(STONE.name, { label: 'mine' })
        .pool({ R: 2 })
        .seat(1)
        .battlefield('Grizzly Bears', { label: 'one' })
        .at('precombatMain', { active: 0 })
        .build();
      const ids = [g.id('mine'), g.id('one')];
      g.act(0).cast(ROULETTE.name).targets(['mine', 'one']).pay();
      g.passAll();
      const lost = gone(g, ids);
      expect(lost).not.toContain(0);
      outcomes.add(lost.length);
    }
    expect([...outcomes].sort()).toEqual([0, 1]);
  });
});
