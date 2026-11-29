// Blame Game deck, counting group: the opponents with a count this turn, read from the wording of Smuggler's Share (CR 121.1, 400.7, 102.2, 608.2c). The card name starts with
// "SYNTHETIC"; the Oracle text is the real wording of the ability.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const LIBRARY = Array.from({ length: 20 }, () => 'Island');

const share = parsed(
  'SYNTHETIC Parsed Share',
  'Enchantment',
  'At the beginning of each end step, draw a card for each opponent who drew two or more cards this turn, then create a Treasure token for each opponent who had two or more lands enter the battlefield under their control this turn.',
  { manaCost: '{2}{W}', colors: ['W'] },
);

describe('the lowering', () => {
  test('the draw counts the opponents with two or more cards drawn', () => {
    expect(share.faces[0]?.abilities[0]).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'endStep', whose: 'each' },
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'draw',
            count: {
              kind: 'playerCount',
              of: {
                kind: 'playersWithTurnCount',
                of: { kind: 'eachOpponent' },
                what: 'cardsDrawn',
                atLeast: 2,
              },
            },
          },
          {
            kind: 'createToken',
            count: {
              kind: 'playerCount',
              of: {
                kind: 'playersWithTurnCount',
                of: { kind: 'eachOpponent' },
                what: 'landsEntered',
                atLeast: 2,
              },
            },
          },
        ],
      },
    });
  });
});

describe('the engine runs it', () => {
  const build = (hand: string[]) =>
    scenario({ seats: 3 })
      .define(share)
      .seat(0)
      .library(...LIBRARY)
      .battlefield('SYNTHETIC Parsed Share')
      .seat(1)
      .library(...LIBRARY)
      .hand(...hand)
      .battlefield('Island', 'Island', 'Island', 'SYNTHETIC Wandering Path')
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 1 })
      .build();

  test('an opponent who drew two cards this turn makes the controller draw one', () => {
    const g = build(['Divination']);
    g.act(1).cast('Divination', { pay: true });
    g.passAll();
    g.advanceTo('end');
    g.passAll();
    g.expect.handSize(0, 1);
  });

  test('an opponent with one card drawn this turn does not', () => {
    const g = build([]);
    g.advanceTo('end');
    g.passAll();
    g.expect.handSize(0, 0);
  });

  test('an opponent who played two lands makes one Treasure', () => {
    const g = build(['Island', 'Island']);
    g.act(1).playLand('Island[0]');
    g.act(1).playLand('Island[0]');
    g.advanceTo('end');
    g.passAll();
    expect(g.view(0).battlefield.filter((p) => p.name === 'Treasure')).toHaveLength(1);
  });
});
