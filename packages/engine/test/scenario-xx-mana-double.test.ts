// "If you tap a permanent for mana, it produces twice as much of that mana instead." (Mana Reflection shape): the `manaDouble` replacement effect. Pins: CR 106.12 (tapping a
// permanent for mana is activating its mana ability with {T} in the cost), CR 614.1a and 614.5 (a replacement effect applies once, so two make four times as much), CR 605.3b (the
// mana ability resolves as it is activated; the payment planner reads what a source makes), CR 605.4a (a triggered mana ability is not doubled). Four seats where an opponent
// matters. Cards: SYNTHETIC, defined here, and SYNTHETIC fixtures (Echo Monument, Twin Spring).
import { describe, expect, test } from 'vitest';
import type { Ability } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import type { CardDefinition } from '../src/cards/definition';
import { singleFace } from '../src/cards/fixtures/helpers';
import { scenario } from '../src/testing/index';

const REFLECTION = 'SYNTHETIC Mana Mirror';
const SACRIFICER = 'SYNTHETIC Spark Gem'; // Sacrifice this artifact: Add {G}. (no {T} in the cost)
const FILTER = 'SYNTHETIC Prism Land'; // {T}: Add {R}{G}, {R}{R} or {G}{G}.
const ECHO = 'SYNTHETIC Echo Monument'; // Whenever you tap a permanent for {C}, add an additional {C}.
const SPRING = 'SYNTHETIC Twin Spring'; // {T}: Add two mana of any one color.
const BIG_SPELL = 'SYNTHETIC Forest Spell';

const enchantment = (name: string, abilities: readonly Ability[]): CardDefinition =>
  singleFace({
    name,
    manaCost: ['4', 'G', 'G'],
    types: ['enchantment'],
    colors: ['G'],
    colorIdentity: ['G'],
    oracleText: 'test',
    abilities,
  });

const mirror = enchantment(REFLECTION, [
  { kind: 'replacement', replacement: { kind: 'manaDouble' } },
]);
const gem = singleFace({
  name: SACRIFICER,
  manaCost: ['1'],
  types: ['artifact'],
  colors: [],
  colorIdentity: ['G'],
  oracleText: 'test',
  abilities: [
    {
      kind: 'mana',
      cost: [{ kind: 'sacrifice', what: { kind: 'this' } }],
      production: { kind: 'fixed', mana: ['G'] },
    },
  ],
});
const prism = singleFace({
  name: FILTER,
  manaCost: null,
  types: ['land'],
  colors: [],
  colorIdentity: ['R', 'G'],
  oracleText: 'test',
  abilities: [
    {
      kind: 'mana',
      cost: [{ kind: 'tap' }],
      production: { kind: 'anyCombination', count: 2, colors: ['R', 'G'] },
    },
  ],
});
// {2}{G}{G}: payable with two Forests alone only when each makes {G}{G}.
const bigSpell = singleFace({
  name: BIG_SPELL,
  manaCost: ['2', 'G', 'G'],
  types: ['sorcery'],
  colors: ['G'],
  colorIdentity: ['G'],
  oracleText: 'test',
  spell: { effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 } },
});

const DEFINED = [mirror, gem, prism, bigSpell];
const table = (seats = 2) => {
  let b = scenario({ seats });
  for (const card of DEFINED) b = b.define(card);
  return b;
};

describe('the cards are valid', () => {
  test.each(DEFINED)('$name', (card) => {
    expect(validateCard(card)).toEqual([]);
  });
});

describe('a permanent tapped for mana makes twice as much of that mana', () => {
  test('a Forest makes {G}{G}', () => {
    const g = table().seat(0).battlefield(REFLECTION, 'Forest').build();
    g.act(0).tapForMana('Forest');
    g.expect.pool(0, 'GG');
  });

  test('without it a Forest makes {G}', () => {
    const g = table().seat(0).battlefield('Forest').build();
    g.act(0).tapForMana('Forest');
    g.expect.pool(0, 'G');
  });

  test('a choice of color is made once and both mana have it', () => {
    const g = table().seat(0).battlefield(REFLECTION, SPRING).build();
    g.act(0).tapForMana(SPRING, { color: 'U' });
    g.expect.pool(0, 'UUUU');
  });

  test('a combination is doubled mana by mana: {R}{G} becomes {R}{R}{G}{G}', () => {
    const g = table().seat(0).battlefield(REFLECTION, FILTER).build();
    g.act(0).tapForMana(FILTER, { combination: 'RRGG' });
    g.expect.pool(0, 'RRGG');
  });

  test('two of them make four times as much (CR 614.5: each applies once)', () => {
    const g = table().seat(0).battlefield(REFLECTION, REFLECTION, 'Forest').build();
    g.act(0).tapForMana('Forest');
    g.expect.pool(0, 'GGGG');
  });

  test('three make eight times as much', () => {
    const g = table().seat(0).battlefield(REFLECTION, REFLECTION, REFLECTION, 'Forest').build();
    g.act(0).tapForMana('Forest');
    g.expect.pool(0, 'GGGGGGGG');
  });

  test('a mana ability with no {T} in its cost is not tapping for mana (CR 106.12)', () => {
    const g = table().seat(0).battlefield(REFLECTION, SACRIFICER).build();
    g.act(0).tapForMana(SACRIFICER);
    g.expect.pool(0, 'G');
  });

  test('a triggered mana ability is not doubled (CR 605.4a): Sol Ring makes four, the Monument adds one', () => {
    const g = table().seat(0).battlefield(REFLECTION, ECHO, 'Sol Ring').build();
    g.act(0).tapForMana('Sol Ring');
    g.expect.pool(0, 'CCCCC');
  });
});

describe("whose permanents: the controller's own, whoever the others are", () => {
  test("an opponent's Mana Mirror does nothing for my Forest, whichever seat they are in", () => {
    for (const seat of [1, 2, 3]) {
      const g = table(4).seat(0).battlefield('Forest').seat(seat).battlefield(REFLECTION).build();
      g.act(0).tapForMana('Forest');
      g.expect.pool(0, 'G');
    }
  });
});

describe('the payment planner counts what a source makes now (CR 601.2g)', () => {
  test('{2}{G}{G} is paid by two Forests when each makes two mana', () => {
    const g = table()
      .seat(0)
      .hand(BIG_SPELL)
      .battlefield(REFLECTION)
      .battlefield('Forest', { label: 'f1' })
      .battlefield('Forest', { label: 'f2' })
      .build();
    g.act(0).cast(BIG_SPELL, { pay: true });
    g.passAll();
    g.expect.tapped('f1', true);
    g.expect.tapped('f2', true);
  });

  test('without it the same two Forests cannot pay for it', () => {
    const g = table().seat(0).hand(BIG_SPELL).battlefield('Forest', 'Forest').build();
    expect(g.act(0).try.cast(BIG_SPELL).ok).toBe(false);
  });
});

// "... three times as much of that mana instead" (`times: 3`): the same effect, tripled.
describe('manaDouble with times: 3', () => {
  const TRIPLE = 'SYNTHETIC Mana Trine';
  const trine = enchantment(TRIPLE, [
    { kind: 'replacement', replacement: { kind: 'manaDouble', times: 3 } },
  ]);
  const board = (...enchantments: string[]) => {
    const b = table().define(trine);
    return b
      .seat(0)
      .battlefield('Forest', ...enchantments)
      .hand(BIG_SPELL);
  };

  test('a land tapped for mana makes three of it, and pays a four mana spell with a second one', () => {
    const g = board(TRIPLE, 'Forest').build();
    g.act(0).cast(BIG_SPELL, { pay: true });
    g.passAll();
    g.expect.life(0, 41);
  });

  test('one that doubles and one that triples make six', () => {
    const g = board(TRIPLE, REFLECTION).build();
    g.act(0).tapForMana('Forest');
    g.expect.pool(0, 'GGGGGG');
  });
});
