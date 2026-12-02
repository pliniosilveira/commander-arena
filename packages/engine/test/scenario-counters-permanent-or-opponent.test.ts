// "When you cast this spell, remove all counters from up to one target permanent or opponent. The next spell you cast this turn costs {1} less to cast for each counter removed this
// way." (Mutated Cultist shape, issue 115): a target that is a permanent or an opponent (`playerOrObject` with a filter that names no card type: any permanent), the counters of the
// permanent (`removeAllCounters`) or of the player (`removeAllPlayerCounters`: poison, energy, experience) all removed and counted (`thisWay` `countersRemoved`), and the next spell of
// any kind made cheaper by that many (`nextSpellModifier` with an empty filter). Pins: CR 115.1 and 115.4 (the target is a permanent or a player; "opponent" is not the controller),
// CR 122.1 and 122.2 (every counter of every kind comes off), CR 608.2c ("this way"), CR 601.2f and 118.7a (a reduction of generic mana, never below zero), CR 611.2a (the effect lasts
// until it is used, or the turn ends). Cards: SYNTHETIC, defined here, and real fixtures.
import { describe, expect, test } from 'vitest';
import type { Ability, Effect } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import type { CardDefinition } from '../src/cards/definition';
import { singleFace } from '../src/cards/fixtures/helpers';
import { scenario } from '../src/testing/index';

const T1 = { kind: 'target', id: 't1' } as const;

const STRIP: Effect = {
  kind: 'sequence',
  effects: [
    { kind: 'removeAllCounters', objects: T1 },
    { kind: 'removeAllPlayerCounters', player: T1 },
    {
      kind: 'nextSpellModifier',
      spells: {},
      lessGeneric: { kind: 'thisWay', what: 'countersRemoved' },
    },
  ],
};

const CULTIST = 'SYNTHETIC Counter Cultist';
const cultist: CardDefinition = singleFace({
  name: CULTIST,
  manaCost: ['B'],
  types: ['creature'],
  subtypes: ['Horror'],
  colors: ['B'],
  colorIdentity: ['B'],
  power: 1,
  toughness: 3,
  oracleText: 'test',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'castSpell', filter: { stackKind: 'spell' }, by: 'you', self: true },
      targets: [
        {
          id: 't1',
          what: { kind: 'playerOrObject', player: 'opponent', filter: {} },
          min: 0,
          max: 1,
        },
      ],
      effect: STRIP,
    } as Ability,
  ],
});

const GIANT = 'Giant Spider'; // {3}{G}
/** The first Giant Spider still in the hand. */
const IN_HAND = { name: GIANT, zone: 'hand', nth: 0 } as const;
const BEARS = 'Grizzly Bears'; // {1}{G}
const FILLER = ['Plains', 'Plains', 'Plains'] as const;

const table = (seats: 3 | 4) => {
  const b = scenario({ seats })
    .define(cultist)
    .seat(0)
    .library(...FILLER)
    .hand(CULTIST, GIANT, GIANT)
    .battlefield('Swamp', 'Forest', 'Forest')
    .battlefield(BEARS, { counters: { '+1/+1': 2, stun: 1 } })
    .seat(1)
    .library(...FILLER)
    .poison(3)
    .energy(2)
    .battlefield(BEARS, { label: 'theirs', counters: { '-1/-1': 1 } })
    .seat(2)
    .library(...FILLER);
  if (seats === 4) b.seat(3).library(...FILLER);
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
};

describe('a target permanent or opponent, its counters removed and counted, the next spell cheaper', () => {
  test('the card is valid', () => {
    expect(validateCard(cultist)).toEqual([]);
  });

  test('an opponent: poison and energy come off, and the next spell costs that much less (never below its colored part)', () => {
    const g = table(4);
    g.act(0).cast(CULTIST, { pay: true });
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    expect(g.state.seats[1]?.poison).toBe(0);
    g.expect.energy(1, 0);
    // Five counters: {3}{G} loses its three generic mana (CR 118.7a: no more), and a Forest is enough.
    g.act(0).cast(IN_HAND, { pay: true });
    g.passAll();
    g.expect.zone(GIANT, 'battlefield', { seat: 0, count: 1 });
  });

  test('a permanent of the controller’s own: every kind of counter comes off and is counted', () => {
    const g = table(3);
    g.act(0).cast(CULTIST, { pay: true });
    g.act(0).chooseTargets({ name: BEARS, seat: 0 });
    g.passAll();
    g.expect.counters({ name: BEARS, seat: 0 }, {});
    g.expect.counters('theirs', { '-1/-1': 1 });
    expect(g.state.seats[1]?.poison).toBe(3);
    // Three counters: {3}{G} costs {G}.
    g.act(0).cast(IN_HAND, { pay: true });
    g.passAll();
    g.expect.zone(GIANT, 'battlefield', { seat: 0, count: 1 });
  });

  test('the controller can’t be the target (an opponent), and nothing chosen removes nothing: the next spell costs full price', () => {
    const g = table(3);
    g.act(0).cast(CULTIST, { pay: true });
    expect(() => g.act(0).chooseTargets({ player: 0 })).toThrow();
    g.act(0).chooseTargets();
    g.passAll();
    g.expect.illegal(0, { cast: IN_HAND });
  });

  test('the reduction is used once, by the next spell (CR 611.2a)', () => {
    const g = table(3);
    g.act(0).cast(CULTIST, { pay: true });
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.act(0).cast(IN_HAND, { pay: true });
    g.passAll();
    g.expect.illegal(0, { cast: IN_HAND });
  });
});
