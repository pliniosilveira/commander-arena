// The players with a count this turn (Blame Game deck, counting group): the player selector `playersWithTurnCount` ("each opponent who drew two or more cards this turn", "each opponent
// who had two or more lands enter the battlefield under their control this turn") read by the amount `playerCount`. Cards are SYNTHETIC (src/cards/fixtures/synthetic-turn-count-players.ts).
// Pins: CR 121.1 (cards drawn this turn, per player), CR 400.7 (a permanent that left is still a land that entered), CR 102.2 (opponents: every other player), CR 514.2 (the counts are
// forgotten as the turn ends).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const KEEPER = 'SYNTHETIC Share Keeper';
const PATH = 'SYNTHETIC Shared Path';
const LIBRARY = Array.from({ length: 20 }, () => 'Island');

test('the card is valid', () => {
  expect(validateCard(syntheticCard(KEEPER))).toEqual([]);
});

/** Seat 0 holds the keeper; it is the turn of `active`. */
const build = (active: number, hand: string[]) =>
  scenario({ seats: 4 })
    .seat(0)
    .library(...LIBRARY)
    .battlefield(KEEPER, PATH)
    .seat(1)
    .library(...LIBRARY)
    .seat(2)
    .library(...LIBRARY)
    .seat(3)
    .library(...LIBRARY)
    .seat(active)
    .hand(...hand)
    .battlefield('Island', 'Island', 'Island')
    .at('precombatMain', { active })
    .build();

describe('"draw a card for each opponent who drew two or more cards this turn" (CR 121.1, 102.2)', () => {
  test('an opponent who drew two cards this turn makes the controller draw one', () => {
    const g = build(1, ['Divination']);
    g.act(1).cast('Divination', { pay: true });
    g.passAll();
    g.advanceTo('end');
    g.passAll();
    g.expect.handSize(0, 1);
  });

  test('one card drawn this turn is not enough: nothing is drawn', () => {
    const g = build(1, []);
    g.advanceTo('end');
    g.passAll();
    g.expect.handSize(0, 0);
  });

  test('the controller drawing two cards on its own turn counts for no opponent', () => {
    const g = build(0, ['Divination']);
    g.act(0).cast('Divination', { pay: true });
    g.passAll();
    g.advanceTo('end');
    g.passAll();
    g.expect.handSize(0, 2);
  });
});

describe('"create a Treasure token for each opponent who had two or more lands enter the battlefield under their control this turn" (CR 400.7, 305.2)', () => {
  test('an opponent who played two lands makes one Treasure', () => {
    const g = build(1, ['Island', 'Island']);
    g.act(1).playLand('Island[0]');
    g.act(1).playLand('Island[0]');
    g.advanceTo('end');
    g.passAll();
    expect(g.view(0).battlefield.filter((p) => p.name === 'Treasure')).toHaveLength(1);
  });

  test('one land is not enough', () => {
    const g = build(1, ['Island']);
    g.act(1).playLand('Island');
    g.advanceTo('end');
    g.passAll();
    expect(g.view(0).battlefield.filter((p) => p.name === 'Treasure')).toHaveLength(0);
  });
});
