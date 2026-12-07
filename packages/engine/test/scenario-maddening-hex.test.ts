// "Whenever enchanted player casts a noncreature spell, roll a d6. This Aura deals damage to that player equal to the result. Then attach this Aura to another one of your opponents
// chosen at random." (Maddening Hex): the cast trigger `castSpell` with `by: 'enchantedPlayer'` and the effect `attachToRandomOpponent`.
// Pins: CR 303.4m (an Aura that enchants a player), CR 601.2i and 603.2 (the ability triggers for the spell the enchanted player casts, not for anyone else's or for a creature
// spell), CR 706.2 (the natural result of the d6 is the damage), CR 120.3 (the Aura is the source of the damage), CR 701.3 and 701.3c (the Aura moves to another opponent of its
// controller, chosen by the seeded generator; a new timestamp), CR 101.4 (a deterministic choice), and a game of two seats: no other opponent, so it stays. Cards are SYNTHETIC,
// defined here.
import { describe, expect, test } from 'vitest';
import type { Ability, Effect } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import type { CardDefinition } from '../src/cards/definition';
import { singleFace } from '../src/cards/fixtures/helpers';
import { isFeatureSupported } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

const HEX = 'SYNTHETIC Maddening Hex';
const SPELL = 'SYNTHETIC Noncreature Spell'; // {R} instant: nothing happens.
const BEAST = 'SYNTHETIC Quick Beast'; // {R} creature with flash.

const ENCHANT_PLAYER: Ability = {
  kind: 'keyword',
  keyword: { kind: 'enchant', filter: {}, player: true },
};

const hexEffect: Effect = {
  kind: 'sequence',
  effects: [
    { kind: 'rollDie', sides: 6 },
    {
      kind: 'dealDamage',
      amount: { kind: 'dieResult' },
      to: { kind: 'controllerOf', of: { kind: 'triggerSubject' } },
      from: { kind: 'this' },
    },
    { kind: 'attachToRandomOpponent', object: { kind: 'this' }, other: true },
  ],
};

const DEFINED: readonly CardDefinition[] = [
  singleFace({
    name: HEX,
    manaCost: ['R'],
    types: ['enchantment'],
    subtypes: ['Aura', 'Curse'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText: 'test',
    abilities: [
      ENCHANT_PLAYER,
      {
        kind: 'triggered',
        trigger: {
          kind: 'castSpell',
          filter: { stackKind: 'spell', notTypes: ['creature'] },
          by: 'enchantedPlayer',
        },
        effect: hexEffect,
      },
    ],
  }),
  singleFace({
    name: SPELL,
    manaCost: ['R'],
    types: ['instant'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText: 'test',
    spell: { effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 0 } },
  }),
  singleFace({
    name: BEAST,
    manaCost: ['R'],
    types: ['creature'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 1,
    toughness: 1,
    oracleText: 'Flash',
    abilities: [{ kind: 'keyword', keyword: { kind: 'flash' } }],
  }),
];

const LIBRARY = Array.from({ length: 10 }, () => 'Plains');

/** `seats` seats; seat 0 casts the Hex at the enchanted player seat 1; every other seat has a spell and a creature with mana. */
const table = (seats: 2 | 3 | 4, seed: number): ScenarioGame => {
  let b = scenario({ seats }).seed(seed);
  for (const card of DEFINED) b = b.define(card);
  b = b
    .seat(0)
    .life(20)
    .library(...LIBRARY)
    .hand(HEX, SPELL)
    .battlefield('Mountain', 'Mountain');
  for (let seat = 1; seat < seats; seat += 1) {
    b = b
      .seat(seat)
      .life(20)
      .library(...LIBRARY)
      .hand(SPELL, BEAST)
      .battlefield('Mountain', 'Mountain');
  }
  const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
  g.act(0).cast(HEX, { targets: [{ player: 1 }], pay: true });
  g.passAll();
  return g;
};

const enchanted = (g: ScenarioGame): number | undefined =>
  g.state.objects[g.id(HEX)]?.attachedToPlayer;

type Rolled = Extract<ScenarioGame['events'][number], { kind: 'dieRolled' }>;
const rolls = (g: ScenarioGame): Rolled[] =>
  g.events.filter((e): e is Rolled => e.kind === 'dieRolled');

/** The player `seat` casts `name` once the seats before it have passed priority, and everything resolves. */
const castBy = (g: ScenarioGame, seat: 0 | 1 | 2 | 3, name: string): void => {
  for (let k = 0; k < seat; k += 1) g.act(k as 0 | 1 | 2 | 3).pass();
  g.act(seat).cast(name, { pay: true });
  g.passAll();
};

describe('the card is valid and the features are supported', () => {
  test.each(DEFINED)('$name', (card) => {
    expect(validateCard(card)).toEqual([]);
  });
  test('features', () => {
    expect(isFeatureSupported('trigger:castEnchantedPlayer')).toBe(true);
    expect(isFeatureSupported('effect:attachToRandomOpponent')).toBe(true);
  });
  test('the cast trigger and the effect need an Aura that enchants a player', () => {
    const plain = singleFace({
      name: 'SYNTHETIC Plain Aura',
      manaCost: ['R'],
      types: ['enchantment'],
      subtypes: ['Aura'],
      colors: ['R'],
      colorIdentity: ['R'],
      oracleText: 'test',
      abilities: [
        { kind: 'keyword', keyword: { kind: 'enchant', filter: { types: ['creature'] } } },
        {
          kind: 'triggered',
          trigger: { kind: 'castSpell', filter: { stackKind: 'spell' }, by: 'enchantedPlayer' },
          effect: { kind: 'attachToRandomOpponent', object: { kind: 'this' } },
        },
      ],
    });
    expect(validateCard(plain).length).toBeGreaterThan(0);
  });
});

describe('"whenever enchanted player casts a noncreature spell" (CR 303.4m, 601.2i, 603.2)', () => {
  test('the Hex enters enchanting the player it targeted', () => {
    const g = table(3, 1);
    expect(enchanted(g)).toBe(1);
  });

  test('the enchanted player casts a noncreature spell: a d6 is rolled and that much damage is dealt to them', () => {
    const g = table(3, 5);
    castBy(g, 1, SPELL);
    const [roll] = rolls(g);
    expect(rolls(g)).toHaveLength(1);
    expect(roll?.sides).toBe(6);
    expect(roll?.seat).toBe(0);
    g.expect.life(1, 20 - (roll?.result ?? 0));
    g.expect.life(0, 20);
    g.expect.life(2, 20);
    g.expect.invariants();
  });

  test('a creature spell of the enchanted player does nothing', () => {
    const g = table(3, 5);
    castBy(g, 1, BEAST);
    expect(rolls(g)).toHaveLength(0);
    g.expect.life(1, 20);
    expect(enchanted(g)).toBe(1);
  });

  test('a spell of the Aura controller or of another opponent does nothing', () => {
    const g = table(3, 5);
    castBy(g, 0, SPELL);
    castBy(g, 2, SPELL);
    expect(rolls(g)).toHaveLength(0);
    expect(enchanted(g)).toBe(1);
    g.expect.life(1, 20);
    g.expect.life(2, 20);
  });
});

describe('"attach this Aura to another one of your opponents chosen at random" (CR 701.3, 101.4)', () => {
  test('it moves to an opponent other than the enchanted player, never the controller', () => {
    for (const seats of [3, 4] as const) {
      const seen = new Set<number | undefined>();
      for (let seed = 1; seed <= 24; seed += 1) {
        const g = table(seats, seed);
        castBy(g, 1, SPELL);
        const now = enchanted(g);
        expect(now).not.toBe(1);
        expect(now).not.toBe(0);
        seen.add(now);
        g.expect.invariants();
      }
      // Three seats: only seat 2 can be picked; four seats: seat 2 or 3, and both turn up over the seeds.
      expect(seen).toEqual(seats === 3 ? new Set([2]) : new Set([2, 3]));
    }
  });

  test('the choice is the seeded generator: the same seed gives the same player', () => {
    const a = table(4, 9);
    const b = table(4, 9);
    castBy(a, 1, SPELL);
    castBy(b, 1, SPELL);
    expect(enchanted(a)).toBe(enchanted(b));
  });

  test('the damage goes to the player who cast it, then the Hex enchants the next one, who is hit by the following spell', () => {
    const g = table(3, 5);
    castBy(g, 1, SPELL);
    const first = rolls(g)[0]?.result ?? 0;
    expect(enchanted(g)).toBe(2);
    // Seat 1 is no longer enchanted: its next spell does nothing; seat 2's does.
    castBy(g, 1, BEAST);
    g.expect.life(1, 20 - first);
    castBy(g, 2, SPELL);
    expect(rolls(g)).toHaveLength(2);
    g.expect.life(2, 20 - (rolls(g)[1]?.result ?? 0));
    // Seats 0 and 1 are the others: it goes to seat 1 (seat 2 is where it was, seat 0 controls it).
    expect(enchanted(g)).toBe(1);
  });

  test('with one opponent there is no other one: it stays attached to that player', () => {
    const g = table(2, 5);
    castBy(g, 1, SPELL);
    expect(rolls(g)).toHaveLength(1);
    expect(enchanted(g)).toBe(1);
    expect(g.state.objects[g.id(HEX)]?.zone).toBe('battlefield');
    g.expect.invariants();
  });
});
