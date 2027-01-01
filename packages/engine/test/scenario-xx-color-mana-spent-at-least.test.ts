// Adamant (Slaying Fire, Embereth Paladin, Foreboding Fruit; CR 106.1, 601.2h, 400.7d, 608.2c): "If at least three red mana was spent to cast this spell, ...", the condition
// `colorManaSpentAtLeast`. The spell reads `StackData.manaSpent.byColor` as it resolves; the permanent it became remembers it (`GameObject.castManaByColor`) for "enters with a +1/+1 counter".
// Pins (checked with `pnpm rule`): CR 601.2h (the mana paid for the total cost), CR 400.7d. Cards are SYNTHETIC, written as AST.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type CardDefinition, type Condition, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const THREE_RED: Condition = { kind: 'colorManaSpentAtLeast', color: 'R', count: 3 };

// "Gain 1 life. Adamant — If at least three red mana was spent to cast this spell, gain 4 life instead." as two gain instructions, the second under the condition.
const BLAZE: CardDefinition = singleFace({
  name: 'SYNTHETIC Adamant Blaze',
  manaCost: ['2', 'R', 'R'],
  types: ['sorcery'],
  colors: ['R'],
  colorIdentity: ['R'],
  oracleText: '',
  spell: {
    effect: {
      kind: 'sequence',
      effects: [
        { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
        {
          kind: 'conditional',
          condition: THREE_RED,
          effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 3 },
        },
      ],
    },
  },
});

// "If at least three red mana was spent to cast this spell, this creature enters with a +1/+1 counter on it."
const PALADIN: CardDefinition = singleFace({
  name: 'SYNTHETIC Adamant Paladin',
  manaCost: ['3', 'R'],
  types: ['creature'],
  subtypes: ['Knight'],
  colors: ['R'],
  colorIdentity: ['R'],
  power: 2,
  toughness: 2,
  oracleText: '',
  abilities: [
    {
      kind: 'replacement',
      replacement: { kind: 'entersWithCounters', counter: '+1/+1', count: 1, onlyIf: THREE_RED },
    },
  ],
});
const LIBRARY = ['Mountain', 'Mountain', 'Mountain', 'Mountain'];

function game(card: CardDefinition, lands: readonly string[]) {
  const b = scenario({ seats: 2 }).define(card);
  b.seat(0)
    .hand(card.name)
    .battlefield(...lands)
    .library(...LIBRARY);
  b.seat(1).library(...LIBRARY);
  return b.at('precombatMain', { active: 0 }).build();
}

describe('the condition', () => {
  test('the cards are valid; a color that is none of the five and a count of zero are refused', () => {
    expect(validateCard(BLAZE)).toEqual([]);
    expect(validateCard(PALADIN)).toEqual([]);
    for (const bad of [
      { kind: 'colorManaSpentAtLeast', color: 'C', count: 3 },
      { kind: 'colorManaSpentAtLeast', color: 'R', count: 0 },
    ]) {
      const wrong = {
        ...BLAZE,
        faces: BLAZE.faces.map((f) => ({
          ...f,
          spell: {
            effect: {
              kind: 'conditional' as const,
              condition: bad as unknown as Condition,
              effect: { kind: 'gainLife' as const, player: { kind: 'you' as const }, amount: 1 },
            },
          },
        })),
      };
      expect(validateCard(wrong).length).toBeGreaterThan(0);
    }
  });
});

describe('a spell reads the mana of each color spent on it as it resolves (CR 601.2h)', () => {
  test('four red mana spent: the condition holds', () => {
    const g = game(BLAZE, ['Mountain', 'Mountain', 'Mountain', 'Mountain']);
    g.act(0).cast(BLAZE.name, { pay: true });
    g.passAll();
    g.expect.life(0, 44);
    g.expect.invariants();
  });

  test('only two red among the mana spent: it does not', () => {
    const g = game(BLAZE, ['Mountain', 'Mountain', 'Island', 'Island']);
    g.act(0).cast(BLAZE.name, { pay: true });
    g.passAll();
    g.expect.life(0, 41);
    g.expect.invariants();
  });

  test('exactly three red among four: it holds (at least three)', () => {
    const g = game(BLAZE, ['Mountain', 'Mountain', 'Mountain', 'Island']);
    g.act(0).cast(BLAZE.name, { pay: true });
    g.passAll();
    g.expect.life(0, 44);
  });
});

describe('a permanent remembers the mana of each color spent on its spell (CR 400.7d)', () => {
  test('cast with three red mana: it enters with the counter', () => {
    const g = game(PALADIN, ['Mountain', 'Mountain', 'Mountain', 'Island']);
    g.act(0).cast(PALADIN.name, { pay: true });
    g.passAll();
    g.expect.counters(PALADIN.name, { '+1/+1': 1 });
    expect(g.find({ name: PALADIN.name, zone: 'battlefield' })[0]?.castManaByColor).toEqual({
      R: 3,
      U: 1,
    });
    g.expect.invariants();
  });

  test('cast with two red mana: it enters without a counter', () => {
    const g = game(PALADIN, ['Mountain', 'Mountain', 'Island', 'Island']);
    g.act(0).cast(PALADIN.name, { pay: true });
    g.passAll();
    g.expect.counters(PALADIN.name, {});
    g.expect.invariants();
  });
});
