// Dragon Whelp's shape (CR 602.2, 603.7c, 608.2c): an ability that counts its activations this turn and, from the fourth, sacrifices the source at the next end step.
// Rulings (2022-09-09, 2022-12-08): the first three activations do nothing more; each later one makes its own delayed ability; activated during the end step, the sacrifice
// waits for the next turn's end step. All cards are SYNTHETIC (src/cards/fixtures/synthetic-heavenly-b.ts).
import { describe, expect, test } from 'vitest';
import { scenario } from '../src/testing/index';

const WHELP = 'SYNTHETIC Overheating Whelp';

function table(mountains = 6) {
  return scenario({ seats: 3 })
    .seat(0)
    .battlefield(WHELP, ...Array.from({ length: mountains }, () => 'Mountain'))
    .library('Mountain', 'Mountain', 'Mountain', 'Mountain')
    .seat(1)
    .library('Mountain', 'Mountain', 'Mountain', 'Mountain')
    .seat(2)
    .library('Mountain', 'Mountain', 'Mountain', 'Mountain')
    .build();
}

const breathe = (g: ReturnType<typeof table>, times: number) => {
  for (let i = 0; i < times; i += 1) {
    g.act(0).activate(WHELP).pay();
    g.passAll();
  }
};

describe('activated four or more times this turn', () => {
  test('three activations only pump: the permanent survives the turn', () => {
    const g = table();
    breathe(g, 3);
    g.expect.pt(WHELP, 5, 3);
    g.advanceTo('upkeep');
    g.expect.zone(WHELP, 'battlefield');
  });

  test('the fourth activation sacrifices it at the next end step', () => {
    const g = table();
    breathe(g, 4);
    g.expect.pt(WHELP, 6, 3);
    g.advanceTo('upkeep');
    g.expect.zone(WHELP, 'graveyard');
  });

  test('activations count as they are made, not as they resolve: four held on the stack', () => {
    const g = table();
    for (let i = 0; i < 4; i += 1) g.act(0).activate(WHELP).pay();
    g.passAll();
    g.advanceTo('upkeep');
    g.expect.zone(WHELP, 'graveyard');
  });
});

describe('activated four or more times this turn: timing and identity', () => {
  test('activated during the end step, the sacrifice waits for the next turn’s end step', () => {
    const g = table();
    g.advanceTo('end');
    breathe(g, 4);
    g.advanceTo('upkeep');
    g.expect.zone(WHELP, 'battlefield');
    g.advanceTo('end');
    g.passAll();
    g.expect.zone(WHELP, 'graveyard');
  });

  test('the count is of this turn only', () => {
    const g = table();
    breathe(g, 3);
    do g.advanceTo('precombatMain', { turn: 'next' });
    while (g.state.turn.activeSeat !== 0);
    breathe(g, 1);
    g.advanceTo('upkeep');
    g.expect.zone(WHELP, 'battlefield');
  });
});
