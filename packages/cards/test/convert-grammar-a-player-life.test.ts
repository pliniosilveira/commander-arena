// "~ enters tapped unless a player has 13 or less life." (Razortrap Gorge, Neglected Manor, Strangled Cemetery, Raucous Carnival, Murky Sewer and the other Duskmourn lands; CR 119.1,
// 614.1c): the condition `lifeTotal` of any player still in the game, the player who controls the land included. SYNTHETIC cards; the Oracle wording is that of reports/families.json.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

const FILLER = ['Island', 'Forest', 'Plains', 'Swamp'] as const;
const LAND = parsed(
  'SYNTHETIC Parsed Gorge',
  'Land',
  '~ enters tapped unless a player has 13 or less life.\n{T}: Add {R}.',
);

describe('the grammar reads the line', () => {
  test('the card is valid', () => {
    expect(validateCard(LAND)).toEqual([]);
  });

  test.each([
    '~ enters tapped unless a player has 13 life.',
    '~ enters tapped unless a player has 13 or less life and 5 or more life.',
    '~ enters tapped unless each player has 13 or less life.',
    '~ enters tapped unless a player has 13 or less life',
  ])('%s is not read', (text) => {
    expect(dropped(text, 'land')).toBeDefined();
  });
});

test('"0 or less life" is a player who has no life left (Heaven Sent; CR 119.1)', () => {
  const zero = parsed(
    'SYNTHETIC Parsed Last Gorge',
    'Land',
    '~ enters tapped unless a player has 0 or less life.',
  );
  expect(zero.faces[0]?.abilities).toMatchObject([
    {
      replacement: {
        kind: 'entersTapped',
        unless: { kind: 'lifeTotal', compare: { cmp: 'atMost', value: 0 }, player: 'any' },
      },
    },
  ]);
});

describe('the engine plays what the grammar read', () => {
  const play = (life0: number, life1: number) => {
    const g = scenario()
      .define(LAND)
      .seat(0)
      .life(life0)
      .library(...FILLER)
      .hand(LAND.name)
      .seat(1)
      .life(life1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).playLand(LAND.name);
    g.passAll();
    return g;
  };

  test('everyone above 13: it enters tapped', () => {
    play(20, 20).expect.tapped(LAND.name);
  });

  test('an opponent at 13: it enters untapped', () => {
    play(20, 13).expect.tapped(LAND.name, false);
  });

  test('you at 7: it enters untapped', () => {
    play(7, 20).expect.tapped(LAND.name, false);
  });

  test('the edge: 14 is still tapped', () => {
    play(14, 14).expect.tapped(LAND.name);
  });
});
