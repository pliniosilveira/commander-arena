// Ranks 2,500 to 3,000, group 5: Folio of Fancies. Real card text from the golden corpus, played through applyAction.
import { describe, expect, test } from 'vitest';
import { real, settle, table } from './convert-2500-g2-helpers';

const FOLIO = real('Folio of Fancies');

const hands = (n: number) => Array.from({ length: n }, () => 'Plains');

describe('Folio of Fancies', () => {
  test('each opponent mills as many cards as their own hand holds; its controller mills none', () => {
    const g = table([FOLIO], (s) =>
      s
        .seat(0)
        .hand(...hands(2))
        .battlefield(FOLIO.name, 'Island', 'Island', 'Island')
        .seat(1)
        .hand(...hands(3))
        .seat(2)
        .hand(...hands(1)),
    );
    g.act(0).activate(FOLIO.name, { ability: 2 }).pay();
    settle(g);
    expect(g.state.seats.map((s) => s.library.length)).toEqual([10, 7, 9]);
    g.expect.invariants();
  });

  test('the X ability draws X for each player', () => {
    const g = table([FOLIO], (s) =>
      s.seat(0).battlefield(FOLIO.name, 'Island', 'Island', 'Island', 'Island'),
    );
    g.act(0).activate(FOLIO.name, { ability: 1 }).x(2).pay();
    settle(g);
    expect(g.state.seats.map((s) => s.hand.length)).toEqual([2, 2, 2]);
  });
});
