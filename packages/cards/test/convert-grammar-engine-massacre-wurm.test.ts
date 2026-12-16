// Massacre Wurm: the REAL Oracle text (the corpus's golden.jsonl) goes through the grammar with no override and is played through applyAction.
// Pins: CR 603.6a (enters-the-battlefield trigger), 704.5f (toughness 0 or less), 700.4 (dies), 603.3b (two triggers of one controller are ordered).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const ELVES = 'Llanowar Elves'; // 1/1
const BEARS = 'Grizzly Bears'; // 2/2
const ANGEL = 'Serra Angel'; // 4/4
const LIBRARY = Array.from({ length: 12 }, () => 'Swamp');

describe('Massacre Wurm', () => {
  const wurm = real('Massacre Wurm');

  // Seat `caster` casts the Wurm; `mine` is the caster's board, `theirs` the other seat's.
  const board = (caster: 0 | 1, mine: readonly string[], theirs: readonly string[]) => {
    const other = caster === 0 ? 1 : 0;
    const b = scenario().define(wurm);
    const seats = [
      (s: typeof b) =>
        s
          .seat(caster)
          .library(...LIBRARY)
          .hand(wurm.name)
          .pool('CCCBBB')
          .life(40)
          .battlefield(...mine),
      (s: typeof b) =>
        s
          .seat(other)
          .library(...LIBRARY)
          .life(40)
          .battlefield(...theirs),
    ];
    return seats
      .reduce((s, f) => f(s), b)
      .at('precombatMain', { active: caster })
      .build();
  };

  for (const caster of [0, 1] as const) {
    const other = caster === 0 ? 1 : 0;
    test(`seat ${caster} casts it: the other seat's 1/1 and 2/2 die, a 4/4 shrinks, its own board is untouched`, () => {
      const g = board(caster, [ELVES], [ELVES, BEARS, ANGEL]);
      g.act(caster).cast(wurm.name, { pay: true });
      g.passAll();
      g.expect.zone(wurm.name, 'battlefield', { seat: caster });
      g.expect.zone(ELVES, 'battlefield', { seat: caster });
      g.expect.zone(ELVES, 'graveyard', { seat: other });
      g.expect.zone(BEARS, 'graveyard', { seat: other });
      g.expect.pt(ANGEL, 2, 2);
    });

    test(`seat ${caster} casts it: one creature of the other seat dying costs 2 life`, () => {
      const g = board(caster, [], [ELVES]);
      g.act(caster).cast(wurm.name, { pay: true });
      g.passAll();
      g.expect.life(other, 38);
      g.expect.life(caster, 40);
    });
  }

  test('a creature of an opponent that dies later (Lightning Bolt) costs its controller 2 life', () => {
    const g = scenario()
      .define(wurm)
      .seat(0)
      .library(...LIBRARY)
      .hand('Lightning Bolt')
      .battlefield(wurm.name)
      .battlefield('Mountain')
      .seat(1)
      .library(...LIBRARY)
      .life(40)
      .battlefield(BEARS)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast('Lightning Bolt', {
      targets: [{ name: BEARS, zone: 'battlefield', seat: 1 }],
      pay: true,
    });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.life(1, 38);
    expect(true).toBe(true);
  });
});
