// Horn of Greed and Manabarbs: their REAL Oracle text through the grammar with no override, played through applyAction. "That player" is the one who played or tapped the land.
import type { SeatId } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { made, real, settle, spell, table } from './convert-2500-g2-helpers';

const HORN = real('Horn of Greed');
const BARBS = real('Manabarbs');
const BOLT = spell('Spark', 'This spell deals 1 damage to any target.', '{1}');
const FETCH = spell('Fetch', 'Search your library for a basic land card, put it onto the battlefield, then shuffle.');
const WASTES = made({ name: 'SYNTHETIC Field', manaCost: '', typeLine: 'Land', oracleText: '{T}: Add {C}.' });

const life = (g: ReturnType<typeof table>, n: SeatId) => g.state.seats[n]?.life ?? 0;
const hand = (g: ReturnType<typeof table>, n: SeatId) => g.state.seats[n]?.hand.length ?? 0;

describe('Horn of Greed', () => {
  test.each([3, 4])('%i seats: the player who plays a land draws, nobody else', (seats) => {
    const g = table([HORN], (b) => b.seat(0).battlefield(HORN.name).seat(1).hand('Plains'), seats, 1);
    const before = [0, 1, 2].map((n) => hand(g, n as SeatId));
    g.act(1).playLand('Plains');
    settle(g);
    expect(hand(g, 1)).toBe((before[1] ?? 0) - 1 + 1);
    expect(hand(g, 0)).toBe(before[0]);
    expect(hand(g, 2)).toBe(before[2]);
  });

  test('a land an effect puts onto the battlefield is not played', () => {
    const g = table([HORN, FETCH], (b) => b.seat(0).battlefield(HORN.name).hand(FETCH.name));
    const before = hand(g, 0);
    g.act(0).cast(FETCH.name, { pay: true });
    settle(g);
    const d = g.state.pending;
    if (d?.kind === 'searchLibrary') g.act(0).searchLibrary('Plains');
    settle(g);
    expect(hand(g, 0)).toBe(before - 1);
  });
});

describe('Manabarbs', () => {
  test.each([3, 4])('%i seats: each land tapped for mana deals 1 to its tapper', (seats) => {
    const g = table(
      [BARBS, BOLT, WASTES],
      (b) => b.seat(0).battlefield(BARBS.name).seat(2).battlefield(WASTES.name).hand(BOLT.name),
      seats,
      2,
    );
    g.act(2).cast(BOLT.name, { targets: [{ player: 1 }], pay: true });
    settle(g);
    expect(life(g, 2)).toBe(39);
    expect(life(g, 1)).toBe(39);
    expect(life(g, 0)).toBe(40);
  });

  test('its controller is hurt too', () => {
    const g = table([BARBS, BOLT], (b) =>
      b.seat(0).battlefield(BARBS.name, 'Plains').hand(BOLT.name),
    );
    g.act(0).cast(BOLT.name, { targets: [{ player: 1 }], pay: true });
    settle(g);
    expect(life(g, 0)).toBe(39);
  });
});
