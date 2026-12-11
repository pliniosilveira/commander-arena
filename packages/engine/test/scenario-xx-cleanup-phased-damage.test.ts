// The cleanup step removes the damage marked on every permanent, phased-out permanents included. Pins: CR 514.2 (Cleanup Step: all damage
// marked on permanents, including phased-out ones, is removed), CR 702.26b (Phasing: a phased-out permanent is treated as though it does not
// exist, except by rules that mention phased-out permanents), CR 702.26a (it phases in as its controller's untap step begins). Phase Guard is
// SYNTHETIC (`src/cards/fixtures/synthetic-hofri.ts`).
import { describe, expect, test } from 'vitest';
import { scenario } from '../src/testing/index';

const PHASE_GUARD = 'SYNTHETIC Phase Guard'; // Flash. When it enters, any number of other target creatures you control phase out.
const SPIDER = 'Giant Spider'; // 2/4
const LIBRARY = Array.from({ length: 10 }, () => 'Island');

describe('CR 514.2: damage on a phased-out permanent is removed in the cleanup step', () => {
  test('a creature that phased out with 2 damage marked has none when it phases in', () => {
    const g = scenario()
      .seat(0)
      .battlefield(SPIDER, { damage: 2 })
      .battlefield('Plains', { count: 3 })
      .hand(PHASE_GUARD)
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(PHASE_GUARD, { pay: true });
    g.passAll();
    g.act(0).chooseTargets(SPIDER);
    g.passAll();
    expect(g.object(SPIDER).zone).toBe('phased');
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('upkeep', { turn: 'next' });
    expect(g.object(SPIDER).zone).toBe('battlefield');
    g.expect.damage(SPIDER, 0);
    g.expect.invariants();
  });
});
