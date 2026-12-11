// An attacking creature removed from combat leaves its blockers blocking (the CR audit, combat area).
// Pins: CR 506.4 (a creature removed from combat stops being an attacking, blocking, blocked or unblocked creature: only that creature), CR 509.1g (a blocking
// creature remains one until it is removed from combat or the combat phase ends), CR 510.1d (a blocking creature that blocks no creature in combat assigns no
// combat damage), CR 510.4 (a blocking creature with first strike as the combat damage step begins gives the phase a first-strike damage step), CR 701.19a
// (a creature that regenerates is removed from combat).
// Cards are SYNTHETIC (src/cards/fixtures/synthetic-keywords-2.ts) or real fixtures.
import { describe, expect, test } from 'vitest';
import { scenario } from '../src/testing/index';

const TROLL = 'SYNTHETIC Regenerating Troll'; // 2/2, {1}{B}: Regenerate this creature.
const KNIGHT = 'Youthful Knight'; // 2/1 first strike
const BEARS = 'Grizzly Bears';
const MURDER = 'Murder';
const LIBRARY = ['Island', 'Island', 'Island'] as const;

/** Seat 0's Troll, with a regeneration shield, attacks; seat 1 blocks it with `blocker`, then Murders it: the Troll regenerates and leaves combat. */
function removedAttacker(blocker: string) {
  const g = scenario()
    .seat(0)
    .battlefield(TROLL, 'Swamp', 'Swamp')
    .library(...LIBRARY)
    .seat(1)
    .battlefield(blocker, 'Swamp', 'Swamp', 'Swamp')
    .hand(MURDER)
    .library(...LIBRARY)
    .build();
  g.act(0).activate(TROLL, { pay: true });
  g.passAll();
  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).attack(TROLL);
  g.advanceTo('declareBlockers', { block: false });
  g.act(1).declareBlockers([{ blocker, attacker: TROLL }]);
  const mark = g.events.length;
  g.act(0).pass();
  g.act(1).cast(MURDER, { targets: [TROLL], pay: true });
  g.passAll();
  g.expect.eventLog([{ kind: 'regenerated' }, { kind: 'removedFromCombat' }], { since: mark });
  return g;
}

describe('CR 506.4, 509.1g: the blocker of an attacker removed from combat is still a blocking creature', () => {
  test('the Troll leaves combat; the Bears still block', () => {
    const g = removedAttacker(BEARS);
    g.expect.combat({ attackers: [], blocks: [{ blocker: BEARS, attacker: TROLL }] });
  });

  test('it assigns no combat damage (CR 510.1d): the Troll is not dealt damage', () => {
    const g = removedAttacker(BEARS);
    g.advanceTo('endOfCombat');
    g.expect.damage(TROLL, 0);
    g.expect.zone(TROLL, 'battlefield', { seat: 0 });
  });

  test('a blocking first striker still makes a first-strike damage step (CR 510.4)', () => {
    const g = removedAttacker(KNIGHT);
    const mark = g.events.length;
    g.advanceTo('endOfCombat');
    g.expect.eventLog([{ kind: 'stepBegan', step: 'firstStrikeDamage' }], { since: mark });
    g.expect.damage(TROLL, 0);
    expect(g.state.turn.step).toBe('endOfCombat');
  });
});
