// "As long as there are seven or more cards in your graveyard, ~ gets +1/+1" (CR 404.1, 611.3a, 613.8): the threshold condition said of a STATIC ability. A static ability of layer 4 or
// 7 may not read a characteristic, so the count is the engine's `cardsInGraveyard` (cards in the graveyard, no kind), not an `amountIs` of a `countOf`. The lines are the real example lines of
// the family of reports/families.json (the owner's run); no real card is marked supported here. That the engine plays it is in the scenario test below.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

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

  test('a kind of card, another graveyard or another zone is not this condition', () => {
    for (const text of [
      'As long as there are seven or more creature cards in your graveyard, this creature gets +1/+1.',
      "As long as there are seven or more cards in an opponent's graveyard, this creature gets +1/+1.",
      'As long as there are seven or more cards in your library, this creature gets +1/+1.',
    ]) {
      expect(dropped(text, 'creature'), text).toMatchObject({ reason: expect.any(String) });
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
