// Elspeth Tirel (Rebellion Rising deck): the REAL Oracle text goes through the grammar with no override and is played through applyAction.
// "−5: Destroy all other permanents except for lands and tokens." destroys every nonland, nontoken permanent but the planeswalker itself (CR 701.8, 110.1, 111.1).
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const ELSPETH = 'Elspeth Tirel';
const SCREECH = 'Battle Screech';
const BEARS = 'Grizzly Bears';
const elspeth = real(ELSPETH);
const screech = real(SCREECH);

function table() {
  return scenario()
    .define(elspeth)
    .define(screech)
    .seat(0)
    .battlefield(ELSPETH, { counters: { loyalty: 5 } })
    .battlefield('Plains', 'Plains', 'Plains', 'Plains', BEARS, 'Sol Ring')
    .hand(SCREECH)
    .library('Plains', 'Plains')
    .seat(1)
    .battlefield('Forest', BEARS, 'Sol Ring')
    .library('Forest', 'Forest')
    .at('precombatMain', { active: 0 })
    .build();
}

describe('Elspeth Tirel: "−5: Destroy all other permanents except for lands and tokens."', () => {
  test('the card is valid', () => {
    expect(validateCard(elspeth)).toEqual([]);
  });

  test('the nonland nontoken permanents of every player are destroyed; lands, tokens and Elspeth stay', () => {
    const g = table();
    g.act(0).cast(SCREECH, { pay: true });
    g.passAll();
    expect(g.find({ name: 'Bird', zone: 'battlefield', seat: 0 })).toHaveLength(2);
    g.act(0).activate(ELSPETH, { ability: 2 });
    g.passAll();
    g.expect.counters(ELSPETH, { loyalty: 0 });
    g.expect.zone(ELSPETH, 'graveyard', { seat: 0 });
    expect(g.find({ name: 'Bird', zone: 'battlefield', seat: 0 })).toHaveLength(2);
    expect(g.find({ name: 'Plains', zone: 'battlefield', seat: 0 })).toHaveLength(4);
    expect(g.find({ name: 'Forest', zone: 'battlefield', seat: 1 })).toHaveLength(1);
    expect(g.find({ name: BEARS, zone: 'battlefield' })).toHaveLength(0);
    expect(g.find({ name: 'Sol Ring', zone: 'battlefield' })).toHaveLength(0);
    expect(g.find({ name: BEARS, zone: 'graveyard', seat: 0 })).toHaveLength(1);
    expect(g.find({ name: BEARS, zone: 'graveyard', seat: 1 })).toHaveLength(1);
    g.expect.invariants();
  });
});
