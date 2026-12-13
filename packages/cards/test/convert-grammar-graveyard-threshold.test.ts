// "As long as there are seven or more cards in your graveyard, ~ gets +1/+1" (CR 404.1, 611.3a, 613.8): the threshold condition said of a STATIC ability. A static ability of layer 4 or
// 7 may not read a characteristic, so the count is the engine's `cardsInGraveyard` (cards in the graveyard, no kind), not an `amountIs` of a `countOf`. The lines are the real example lines of
// the family of reports/families.json (the owner's run); no real card is marked supported here. That the engine plays it is in the scenario test below.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';
import { readAll } from './parser-p5-helpers';

describe('"there are N or more cards in your graveyard" in a static ability (CR 404.1, 611.3a)', () => {
  test('"As long as ..., ~ gets +1/+1 and can\'t block." (the condition first)', () => {
    expect(
      readAll(
        "As long as there are seven or more cards in your graveyard, this creature gets +1/+1 and can't block.",
        'creature',
      ).abilities,
    ).toMatchObject([
      {
        kind: 'static',
        condition: { kind: 'cardsInGraveyard', compare: { cmp: 'atLeast', value: 7 } },
      },
      {
        kind: 'static',
        condition: { kind: 'cardsInGraveyard', compare: { cmp: 'atLeast', value: 7 } },
      },
    ]);
  });

  test('"~ gets +3/+3 as long as ..." (the condition last)', () => {
    expect(
      readAll(
        'This creature gets +3/+3 as long as there are seven or more cards in your graveyard.',
        'creature',
      ).abilities,
    ).toMatchObject([
      {
        kind: 'static',
        condition: { kind: 'cardsInGraveyard', compare: { cmp: 'atLeast', value: 7 } },
      },
    ]);
  });

  test.each([
    [
      'As long as there are eight or more cards in your graveyard, this creature has base power and toughness 8/8.',
      8,
    ],
    ['This creature has deathtouch as long as there are four or more cards in your graveyard.', 4],
    [
      'Enchanted creature has shroud as long as there are seven or more cards in your graveyard.',
      7,
    ],
  ] as const)('"%s"', (text, value) => {
    const type = text.startsWith('Enchanted') ? 'enchantment' : 'creature';
    const abilities = readAll(text, type, type === 'enchantment' ? ['Aura'] : []).abilities;
    expect(abilities[0]).toMatchObject({
      kind: 'static',
      condition: { kind: 'cardsInGraveyard', compare: { cmp: 'atLeast', value } },
    });
  });

  test('another graveyard or another zone is not supported (never half read)', () => {
    for (const text of [
      "As long as there are seven or more cards in an opponent's graveyard, ~ gets +1/+1.",
      'As long as there are seven or more cards in a graveyard, ~ gets +1/+1.',
    ]) {
      const imported = parseOnly(
        syntheticCard({
          name: 'SYNTHETIC Not Read',
          typeLine: 'Creature — Test',
          oracleText: text.replaceAll('~', 'SYNTHETIC Not Read'),
          power: '2',
          toughness: '2',
        }),
      );
      expect(imported.support.status, text).not.toBe('supported');
    }
  });
});

describe('the threshold plays (CR 404.1, 613.1)', () => {
  const GROWER = parsed(
    'SYNTHETIC Grave Grower',
    'Creature — Test',
    'As long as there are seven or more cards in your graveyard, ~ gets +3/+3.',
    { manaCost: '{1}{B}', power: '2', toughness: '2' },
  );

  test('is valid', () => {
    expect(validateCard(GROWER)).toEqual([]);
  });

  const table = (cards: number) =>
    scenario({ seats: 2 })
      .define(GROWER)
      .seat(0)
      .battlefield(GROWER.name)
      .graveyard(...Array.from({ length: cards }, () => 'Plains'))
      .seat(1)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('six cards: 2/2', () => {
    table(6).expect.pt(GROWER.name, 2, 2);
  });

  test('seven cards: 5/5', () => {
    table(7).expect.pt(GROWER.name, 5, 5);
  });
});

describe('a kind of card in the threshold counts only that kind (CR 404.1, 205.2a)', () => {
  const KIND = parsed(
    'SYNTHETIC Creature Grower',
    'Creature — Test',
    'As long as there are three or more creature cards in your graveyard, ~ gets +3/+3.',
    { manaCost: '{1}{B}', power: '2', toughness: '2' },
  );
  const table = (grave: readonly string[]) =>
    scenario({ seats: 2 })
      .define(KIND)
      .seat(0)
      .battlefield(KIND.name)
      .graveyard(...grave)
      .seat(1)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('two creature cards and lands: 2/2', () => {
    table(['Llanowar Elves', 'Llanowar Elves', 'Plains', 'Plains']).expect.pt(KIND.name, 2, 2);
  });

  test('three creature cards: 5/5', () => {
    table(['Llanowar Elves', 'Llanowar Elves', 'Llanowar Elves']).expect.pt(KIND.name, 5, 5);
  });
});

describe('the same count of another zone of yours (CR 401.1, 402.1)', () => {
  const HAND = parsed(
    'SYNTHETIC Hand Grower',
    'Creature — Test',
    'As long as you have three or more cards in your hand, ~ gets +3/+3.',
    { manaCost: '{1}{B}', power: '2', toughness: '2' },
  );
  const table = (hand: readonly string[]) =>
    scenario({ seats: 2 })
      .define(HAND)
      .seat(0)
      .battlefield(HAND.name)
      .hand(...hand)
      .seat(1)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('two cards in hand: 2/2, three: 5/5', () => {
    table(['Plains', 'Plains']).expect.pt(HAND.name, 2, 2);
    table(['Plains', 'Plains', 'Plains']).expect.pt(HAND.name, 5, 5);
  });
});

describe('a count of the library in a static ability (CR 401.1)', () => {
  const LIB = parsed(
    'SYNTHETIC Library Grower',
    'Creature — Test',
    'As long as there are three or more cards in your library, ~ gets +3/+3.',
    { manaCost: '{1}{B}', power: '2', toughness: '2' },
  );
  const table = (library: readonly string[]) =>
    scenario({ seats: 2 })
      .define(LIB)
      .seat(0)
      .battlefield(LIB.name)
      .library(...library)
      .seat(1)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('two cards: 2/2, three: 5/5', () => {
    table(['Plains', 'Plains']).expect.pt(LIB.name, 2, 2);
    table(['Plains', 'Plains', 'Plains']).expect.pt(LIB.name, 5, 5);
  });
});
