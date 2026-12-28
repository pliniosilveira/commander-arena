// Ranks 2,500 to 3,000, group 6: Paradox Haze. Real card text from the golden corpus, played through applyAction.
import { describe, expect, test } from 'vitest';
import { creature, real, table } from './convert-2500-g2-helpers';

const HAZE = real('Paradox Haze');
const TICKER = creature(
  'Ticker',
  'At the beginning of your upkeep, you gain 1 life.',
  2,
  2,
  '{1}{W}',
);

const board = (hazes = 1) =>
  table(
    [HAZE, TICKER],
    (s) => {
      s.seat(0).battlefield(TICKER.name, ...Array.from({ length: 6 }, () => 'Island'));
      s.seat(0).hand(...Array.from({ length: hazes }, () => HAZE.name));
      return s.seat(0);
    },
    3,
  );

/** Casts each Haze at seat 0 itself, then passes until the upkeeps of the next turn of seat 0 are over. */
function nextUpkeeps(g: ReturnType<typeof board>, hazes: number) {
  for (let n = 0; n < hazes; n += 1) {
    g.act(0).cast(
      { name: HAZE.name, zone: 'hand', nth: 0 },
      { targets: [{ player: 0 }], pay: true },
    );
    for (let i = 0; i < 8 && g.state.stack.length > 0; i += 1) {
      const d = g.state.pending;
      if (d?.kind === 'priority') g.act(d.seat).pass();
    }
  }
  const before = g.state.seats[0]?.life ?? 0;
  const turn = g.state.turn.number;
  let steps = 0;
  let last = '';
  for (let i = 0; i < 400; i += 1) {
    const t = g.state.turn;
    if (t.number > turn && t.activeSeat === 0 && t.step === 'precombatMain') break;
    const d = g.state.pending;
    if (t.activeSeat === 0 && t.number > turn) {
      const here = `${t.step}:${t.upkeepsBegun ?? 0}`;
      if (t.step === 'upkeep' && here !== last) steps += 1;
      last = here;
    }
    if (d?.kind === 'priority') g.act(d.seat).pass();
    else if (d?.kind === 'orderTriggers')
      g.act(d.seat).orderTriggers(...d.triggers.map((_, k) => k));
    else if (d?.kind === 'declareAttackers') g.act(d.seat).declareAttackers([]);
    else throw new Error(`stuck at ${d?.kind}`);
  }
  return { steps, gained: (g.state.seats[0]?.life ?? 0) - before };
}

describe('Paradox Haze', () => {
  test('adds one upkeep step to the enchanted player, after the first one', () => {
    const g = board();
    expect(nextUpkeeps(g, 1)).toEqual({ steps: 2, gained: 2 });
    g.expect.invariants();
  });

  test('two of them add two, and the added upkeeps do not trigger them again', () => {
    const g = board(2);
    expect(nextUpkeeps(g, 2)).toEqual({ steps: 3, gained: 3 });
  });
});
