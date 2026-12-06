// "After this main phase, there is an additional combat phase followed by an additional main phase" (Seize the Day).
// Pins: CR 500.8 (phases are added directly after the phase that is going on), CR 505.1a (an additional main phase is a postcombat main phase),
// CR 500.10. The card is SYNTHETIC (src/cards/fixtures/synthetic-dragons-combat.ts).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const SPELL = 'SYNTHETIC Second Wind';
const LIBRARY = Array.from({ length: 12 }, () => 'Mountain');

describe('an additional combat phase and an additional main phase', () => {
  test('the card is valid', () => {
    expect(validateCard(syntheticCard(SPELL))).toEqual([]);
  });

  test('only the text of a sorcery adds a main phase', () => {
    const card = syntheticCard(SPELL);
    const face = card.faces[0];
    if (face === undefined) throw new Error('no face');
    const ability = {
      kind: 'triggered',
      trigger: { kind: 'attacks', what: { kind: 'this' } },
      effect: { kind: 'extraCombat', thenMain: true },
    };
    expect(
      validateCard({ ...card, faces: [{ ...face, spell: null, abilities: [ability] }] } as never)
        .length,
    ).toBeGreaterThan(0);
  });

  test('cast in the first main phase: a combat, a main phase, then the turn goes on', () => {
    const g = scenario()
      .seat(0)
      .library(...LIBRARY)
      .battlefield('Mountain', 'Mountain', 'Mountain')
      .hand(SPELL)
      .seat(1)
      .library(...LIBRARY)
      .build();
    g.advanceTo('precombatMain');
    g.act(0).cast(SPELL);
    g.act(0).payAuto();
    g.passAll();
    g.expect.life(0, 41);
    const steps: string[] = [];
    for (let i = 0; i < 40 && g.state.turn.step !== 'end'; i += 1) {
      const last = steps[steps.length - 1];
      if (last !== g.state.turn.step) steps.push(g.state.turn.step);
      if (g.state.pending?.kind === 'declareAttackers') g.act(0).attack([]);
      else g.passAll();
    }
    // the added combat phase and main phase come right after the first main phase, then the turn's own combat and second main phase
    expect(steps.filter((s) => s === 'beginningOfCombat')).toHaveLength(2);
    expect(steps.filter((s) => s === 'postcombatMain')).toHaveLength(2);
    expect(steps.indexOf('postcombatMain')).toBeLessThan(steps.lastIndexOf('beginningOfCombat'));
    g.expect.invariants();
  });
});
