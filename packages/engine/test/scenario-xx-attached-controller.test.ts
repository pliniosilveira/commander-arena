// "Enchanted creature gets +1/+1 for each card in its controller's hand." and "At the beginning of the draw step of enchanted creature's controller, that player draws an additional
// card." (SYNTHETIC cards of this file; the real card runs through the grammar in packages/cards/test/convert-grammar-engine-adaptive-b.test.ts).
// Pins: CR 402.1 (a hand: the cards its owner holds), CR 613.4c and 611.3a (a count in a +N/+N follows the board), CR 303.4b (an Aura's controller need not control what it enchants), CR 603.2b
// (a step trigger fires as the step begins), CR 504.2 (the draw step and its triggers); "that player" is the player whose turn it is (`triggerPlayer`).
import { describe, expect, test } from 'vitest';
import type { Ability } from '../src/ast/types';
import type { CardDefinition } from '../src/cards/definition';
import { singleFace } from '../src/cards/fixtures/helpers';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const aura = (name: string, abilities: readonly Ability[]): CardDefinition =>
  singleFace({
    name,
    manaCost: ['1', 'W'],
    types: ['enchantment'],
    subtypes: ['Aura'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText: 'SYNTHETIC',
    abilities: [
      { kind: 'keyword', keyword: { kind: 'enchant', filter: { types: ['creature'] } } },
      ...abilities,
    ],
  });

const HAND = aura('SYNTHETIC Hand Boon', [
  {
    kind: 'static',
    static: {
      kind: 'modifyPt',
      subject: { kind: 'attached' },
      power: { kind: 'affectedControllerHandSize' },
      toughness: { kind: 'affectedControllerHandSize', factor: 2 },
    },
  },
]);

const DRAW = aura('SYNTHETIC Extra Draw', [
  {
    kind: 'triggered',
    trigger: { kind: 'step', step: 'draw', whose: 'enchantedController' },
    effect: { kind: 'draw', player: { kind: 'triggerPlayer' }, count: 1 },
  },
]);

const LIBRARY = Array.from({ length: 8 }, () => 'Plains');

describe('the cards are valid', () => {
  test.each([HAND, DRAW])('$name', (card) => {
    expect(validateCard(card)).toEqual([]);
  });
});

describe('a count of the hand of the controller of the affected permanent', () => {
  const game = (hand: number) => {
    const b = scenario({ seats: 3 }).define(HAND);
    b.seat(0)
      .hand('Island', 'Island', 'Island', 'Island', 'Island')
      .library(...LIBRARY);
    b.seat(1).library(...LIBRARY);
    const mine = b
      .seat(2)
      .battlefield('Grizzly Bears')
      .library(...LIBRARY);
    if (hand > 0) mine.hand(...Array.from({ length: hand }, () => 'Plains'));
    b.seat(0).battlefield(HAND.name, { attachedTo: 'Grizzly Bears' });
    return b.at('precombatMain', { active: 2, turn: 3 }).build();
  };

  test("counts the hand of the creature's controller, not the Aura's (five cards in seat 0's hand)", () => {
    game(0).expect.pt('Grizzly Bears', 2, 2);
    game(3).expect.pt('Grizzly Bears', 5, 8);
  });

  test('follows the hand as it changes (a land played leaves the hand)', () => {
    const g = game(3);
    g.act(2).playLand('Plains[0]');
    g.expect.pt('Grizzly Bears', 4, 6);
  });
});

describe('the draw step of the controller of the enchanted creature', () => {
  const game = (active: number) => {
    const b = scenario({ seats: 3 }).define(DRAW);
    b.seat(0).library(...LIBRARY);
    b.seat(1)
      .battlefield('Grizzly Bears')
      .library(...LIBRARY);
    b.seat(2).library(...LIBRARY);
    b.seat(0).battlefield(DRAW.name, { attachedTo: 'Grizzly Bears' });
    const g = b.at('upkeep', { active, turn: active + 1 }).build();
    g.advanceTo('draw');
    g.advanceTo('precombatMain');
    return g;
  };

  test("their own draw step draws one more card for them (the Aura's controller draws nothing)", () => {
    const g = game(1);
    g.expect.handSize(1, 2);
    g.expect.handSize(0, 0);
    g.expect.handSize(2, 0);
  });

  test.each([0, 2])("seat %i's draw step is not the enchanted creature's controller's", (seat) => {
    const g = game(seat);
    g.expect.handSize(seat, 1);
    g.expect.handSize(1, 0);
  });
});

describe('only an Aura or Equipment has the step of what it is attached to', () => {
  test('a creature with it is refused', () => {
    const card = singleFace({
      name: 'SYNTHETIC Wrong Draw',
      manaCost: ['1', 'W'],
      types: ['creature'],
      subtypes: ['Human'],
      colors: ['W'],
      colorIdentity: ['W'],
      power: 1,
      toughness: 1,
      oracleText: 'SYNTHETIC',
      abilities: DRAW.faces[0]?.abilities.filter((a) => a.kind === 'triggered') ?? [],
    });
    expect(validateCard(card).length).toBeGreaterThan(0);
  });
});
