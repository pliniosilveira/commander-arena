// "{T}: You may cast spells from your hand this turn without paying their mana costs." (the permission of Yusri, Fortune's Flame): the card is SYNTHETIC
// (src/cards/fixtures/synthetic-coin.ts). Pins: CR 118.9 (alternative cost: no mana cost), CR 611.2a (until end of turn), CR 601.3 (timing is unchanged).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const FREE = 'SYNTHETIC Coin Freecaster';

function start() {
  return scenario()
    .seat(0)
    .life(20)
    .library('Plains', 'Plains', 'Plains')
    .hand('Grizzly Bears')
    .battlefield(FREE)
    .seat(1)
    .life(20)
    .library('Plains', 'Plains', 'Plains')
    .hand('Grizzly Bears')
    .at('precombatMain', { active: 0 })
    .build();
}

describe('free casts from the hand', () => {
  test('the card is valid', () => {
    expect(validateCard(syntheticCard(FREE))).toEqual([]);
  });

  test('without the permission a spell cannot be cast with no mana', () => {
    const g = start();
    g.expect.illegal(0, { cast: 'Grizzly Bears', alternative: 'free' });
  });

  test('the permission lets the controller cast from the hand for nothing', () => {
    const g = start();
    g.act(0).activate(FREE);
    g.passAll();
    g.expect.legal(0, { cast: 'Grizzly Bears', alternative: 'free' });
    g.act(0).cast('Grizzly Bears', { alternative: 'free', pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
  });

  test('it ends with the turn and never helps another player', () => {
    const g = start();
    g.act(0).activate(FREE);
    g.passAll();
    g.expect.illegal(1, { cast: 'Grizzly Bears', alternative: 'free' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.illegal(0, { cast: 'Grizzly Bears', alternative: 'free' });
  });
});
