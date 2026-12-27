// Bruvac the Grandiloquent: its REAL Oracle text through the grammar with no override, played through applyAction. An opponent's mill is doubled, the controller's is not (CR 614.1a).
import { describe, expect, test } from 'vitest';
import { creature, real, settle, spell, table } from './convert-2500-g2-helpers';

const BRUVAC = real('Bruvac the Grandiloquent');
const MILL = spell('Mill', 'Target player mills two cards.');
const CRYSTAL = creature(
  'Crystal',
  'If an opponent would mill one or more cards, they mill that many cards plus one instead.',
);
const CARDS = [BRUVAC, MILL, CRYSTAL];

const milled = (g: ReturnType<typeof table>, n: number) => g.state.seats[n]?.graveyard.length ?? 0;

function run(at: 0 | 1 | 2, mine: readonly string[]): number {
  const g = table(CARDS, (b) =>
    b
      .seat(0)
      .battlefield(...mine)
      .hand(MILL.name),
  );
  g.act(0).cast(MILL.name, { targets: [{ player: at }], pay: true });
  settle(g);
  return milled(g, at) - (at === 0 ? 1 : 0);
}

describe('Bruvac the Grandiloquent', () => {
  test('an opponent mills twice that many, the second opponent too', () => {
    expect(run(1, [BRUVAC.name])).toBe(4);
    expect(run(2, [BRUVAC.name])).toBe(4);
  });

  test('the controller mills as said', () => {
    expect(run(0, [BRUVAC.name])).toBe(2);
  });

  test('two of them would be four times, and an adding effect applies after the doubling', () => {
    expect(run(1, [BRUVAC.name, CRYSTAL.name])).toBe(5);
  });
});
