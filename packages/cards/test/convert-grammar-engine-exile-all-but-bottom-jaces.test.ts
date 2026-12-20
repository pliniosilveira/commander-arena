// "0: Exile all but the bottom card of each opponent's library. Activate only if there are twenty-five or more loyalty counters among Jaces you control." (Jace, Reality Sculptor,
// issue 1144), on SYNTHETIC planeswalkers with only that line (the rest of Jace is built elsewhere). Pins: CR 701.13 and 401.1 (every card above the bottom one is exiled, of each opponent's
// library, CR 101.4), CR 602.5b (an activation restriction, read as the ability is activated), CR 122.1 (the loyalty counters among the controller's Jaces added together), CR 205.3j (a Jace
// is a planeswalker with that subtype), CR 606.3 (still once a turn). Three seats.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const LINE =
  "0: Exile all but the bottom card of each opponent's library. Activate only if there are twenty-five or more loyalty counters among Jaces you control.";
const SCULPTOR = parsed('SYNTHETIC Bottom Sculptor', 'Legendary Planeswalker — Jace', LINE, {
  manaCost: '{3}{U}{U}',
  loyalty: '5',
  colors: ['U'],
});
const OTHER_JACE = parsed(
  'SYNTHETIC Bottom Mind',
  'Legendary Planeswalker — Jace',
  '+1: You gain 1 life.',
  {
    manaCost: '{2}{U}',
    loyalty: '3',
    colors: ['U'],
  },
);
const NOT_JACE = parsed(
  'SYNTHETIC Bottom Flame',
  'Legendary Planeswalker — Chandra',
  '+1: You gain 1 life.',
  {
    manaCost: '{2}{R}',
    loyalty: '3',
    colors: ['R'],
  },
);
const LIBRARY = (n: number) => Array.from({ length: n }, () => 'Island');

function board(sculptor: number, extra?: { name: string; loyalty: number }) {
  const b = scenario({ seats: 3 }).define(SCULPTOR).define(OTHER_JACE).define(NOT_JACE);
  b.seat(0)
    .library(...LIBRARY(5))
    .battlefield(SCULPTOR.name, { counters: { loyalty: sculptor } });
  if (extra !== undefined) b.battlefield(extra.name, { counters: { loyalty: extra.loyalty } });
  b.seat(1).library(...LIBRARY(4), 'Forest');
  b.seat(2).library(...LIBRARY(6), 'Mountain');
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

describe("Exile all but the bottom card of each opponent's library, with twenty-five loyalty among Jaces", () => {
  test('with 25 loyalty counters it exiles every card but the bottom one of each opponent', () => {
    const g = board(25);
    g.act(0).activate(SCULPTOR.name, { ability: 0 });
    g.passAll();
    g.expect.librarySize(1, 1);
    g.expect.librarySize(2, 1);
    g.expect.zone('Forest', 'library', { seat: 1 });
    g.expect.zone('Mountain', 'library', { seat: 2 });
    g.expect.librarySize(0, 5);
    expect(g.find({ name: 'Island', zone: 'exile' })).toHaveLength(10);
    g.expect.invariants();
  });

  test('with 24 loyalty counters it cannot be activated', () => {
    const g = board(24);
    expect(() => g.act(0).activate(SCULPTOR.name, { ability: 0 })).toThrow();
  });

  test('the counters of another Jace the controller has count too', () => {
    const g = board(13, { name: OTHER_JACE.name, loyalty: 12 });
    g.act(0).activate(SCULPTOR.name, { ability: 0 });
    g.passAll();
    g.expect.librarySize(1, 1);
  });

  test('the counters of a planeswalker that is no Jace do not count', () => {
    const g = board(13, { name: NOT_JACE.name, loyalty: 12 });
    expect(() => g.act(0).activate(SCULPTOR.name, { ability: 0 })).toThrow();
  });

  test("an opponent's Jace does not count", () => {
    const b = scenario({ seats: 3 }).define(SCULPTOR).define(OTHER_JACE);
    b.seat(0)
      .library(...LIBRARY(5))
      .battlefield(SCULPTOR.name, { counters: { loyalty: 13 } });
    b.seat(1)
      .library(...LIBRARY(5))
      .battlefield(OTHER_JACE.name, { counters: { loyalty: 12 } });
    b.seat(2).library(...LIBRARY(5));
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    expect(() => g.act(0).activate(SCULPTOR.name, { ability: 0 })).toThrow();
  });
});
