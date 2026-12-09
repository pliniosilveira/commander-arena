// CasualAgent and Fuse (CR 702.102), on real engine states built with the scenario DSL: a split card with Fuse is cast as both halves when the engine offers it (both halves have their
// targets and the mana pays for both), else as one half; the targets it then chooses are legal and the fused spell resolves. SYNTHETIC Leap // Kick is an engine fixture: Leap {1}{U}
// "flying counter and base 5/5 on target creature you control", Kick {1}{R} "target creature you control deals damage equal to its power to target creature an opponent controls".
import { applyAction } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent } from '../src/index';
import { answer, answerFor, expectLegal } from './casual-helpers';

const LEAP = 'SYNTHETIC Leap // Kick';

const game = (lands: readonly string[]) =>
  scenario()
    .seat(0)
    .hand(LEAP)
    .battlefield(...lands)
    .battlefield('Grizzly Bears')
    .seat(1)
    .battlefield('Giant Spider')
    .at('precombatMain', { active: 0 })
    .build();

describe('Fuse', () => {
  test('casts both halves when it may, and plays the fused spell through', async () => {
    const g = game(['Island', 'Island', 'Mountain', 'Mountain']);
    const cast = await answerFor(g);
    expect(cast).toEqual({ kind: 'castSpell', object: g.id(LEAP), face: 2 });
    expectLegal(g, cast);
    g.choose(0, cast);
    const agent = new CasualAgent({ seed: 1 });
    // Answer every decision (targets, mana, priority) until the spell has left the stack.
    for (let i = 0; i < 40 && g.find({ name: LEAP, zone: 'graveyard' }).length === 0; i += 1) {
      const pending = g.state.pending;
      if (pending === null) break;
      const action = await answer(g, agent);
      const applied = applyAction(g.state, pending.seat, action);
      expect(applied.ok).toBe(true);
      g.choose(pending.seat, action);
    }
    expect(g.find({ name: LEAP, zone: 'graveyard' })).toHaveLength(1);
    // Leap made the Bears a 5/5, then Kick dealt 5 damage to the Giant Spider (2/4).
    expect(g.find({ name: 'Giant Spider', zone: 'graveyard' })).toHaveLength(1);
  });

  test('casts one half when the mana does not pay for both', async () => {
    const g = game(['Island', 'Mountain', 'Mountain']);
    const cast = await answerFor(g);
    expect(cast.kind).toBe('castSpell');
    expect(cast.kind === 'castSpell' ? cast.face : undefined).not.toBe(2);
    expectLegal(g, cast);
  });
});
