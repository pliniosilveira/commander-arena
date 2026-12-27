// Ranks 2,500 to 3,000, group 1: Savage Beating. Real card text from the golden corpus, played through applyAction.
import { describe, expect, test } from 'vitest';
import { creature, real, settle, table } from './convert-2500-g2-helpers';

const BEATING = real('Savage Beating');
const BEAR = creature('Bear', '', 2, 2, '{1}{G}');

const board = (active = 0) =>
  table(
    [BEATING, BEAR],
    (s) =>
      s
        .seat(0)
        .hand(BEATING.name)
        .battlefield(...Array.from({ length: 7 }, () => 'Mountain'), BEAR.name),
    3,
    active,
  );

describe('Savage Beating', () => {
  test('is cast only during combat on your turn', () => {
    const g = board();
    expect(g.act(0).try.cast(BEATING.name).ok).toBe(false);
    g.advanceTo('beginningOfCombat');
    expect(g.act(0).try.cast(BEATING.name).ok).toBe(true);
  });

  test("not during another player's combat", () => {
    const g = board(1);
    g.advanceTo('beginningOfCombat');
    g.act(1).pass();
    g.act(2).pass();
    expect(g.act(0).try.cast(BEATING.name).ok).toBe(false);
  });

  test('entwined: double strike, untap and an additional combat phase', () => {
    const g = board();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: BEAR.name, target: { player: 1 } }]);
    g.act(0).cast(BEATING.name, { modes: [0, 1], pay: true });
    settle(g);
    expect(g.object(BEAR.name).tapped).toBe(false);
    expect(g.view(0).battlefield.find((o) => o.name === BEAR.name)?.keywords).toContain(
      'doubleStrike',
    );
    g.expect.invariants();
    // The added combat phase follows the one the spell was cast in, with no main phase between.
    const steps: string[] = [];
    for (let i = 0; i < 60 && !steps.includes('postcombatMain'); i += 1) {
      const d = g.state.pending;
      if (d?.kind === 'priority') g.act(d.seat).pass();
      else if (d?.kind === 'declareAttackers') g.act(d.seat).declareAttackers([]);
      else break;
      if (steps.at(-1) !== g.state.turn.step) steps.push(g.state.turn.step);
    }
    expect(steps.indexOf('beginningOfCombat')).toBeGreaterThanOrEqual(0);
    expect(steps.indexOf('beginningOfCombat')).toBeLessThan(steps.indexOf('postcombatMain'));
  });
});
