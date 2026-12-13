// Modular (CR 702.43a, 702.43b): "This permanent enters with N +1/+1 counters on it" and "When this
// permanent is put into a graveyard from the battlefield, you may put a +1/+1 counter on target
// artifact creature for each +1/+1 counter on this permanent."
// Pins: CR 702.43a (the static half, the trigger, "may", artifact creatures only, the counters it
// had as it left the battlefield: CR 603.10a, 608.2h), CR 702.43b (each instance works separately).
// Cards are SYNTHETIC (src/cards/fixtures/synthetic-keyword-batch.ts) or real fixtures.
import { describe, test } from 'vitest';
import { scenario } from '../src/testing/index';
import { settle } from './keyword-trigger-helpers';

const BOT = 'SYNTHETIC Modular Bot'; // 0/0 artifact creature, modular 2
const DOUBLE = 'SYNTHETIC Double Modular Bot'; // modular 1 twice
const GOLEM = 'SYNTHETIC Artifact Golem'; // 2/? artifact creature
const BEARS = 'Grizzly Bears'; // creature, not an artifact
const BOLT = 'Lightning Bolt';

describe('CR 702.43a (Modular): the static ability', () => {
  test('a creature with modular 2 enters with two +1/+1 counters', () => {
    const g = scenario().seat(0).hand(BOT).battlefield('Mountain', 'Mountain').build();
    g.act(0).cast({ name: BOT, zone: 'hand', nth: 0 }, { pay: true });
    g.passAll();
    g.expect.counters(BOT, { '+1/+1': 2 });
    g.expect.pt(BOT, 2, 2);
  });

  test('two instances put their counters on it together (702.43b)', () => {
    const g = scenario()
      .seat(0)
      .hand(DOUBLE)
      .battlefield('Mountain', 'Mountain', 'Mountain')
      .build();
    g.act(0).cast({ name: DOUBLE, zone: 'hand', nth: 0 }, { pay: true });
    g.passAll();
    g.expect.counters(DOUBLE, { '+1/+1': 2 });
  });
});

describe('CR 702.43a (Modular): the triggered ability', () => {
  const dying = (extra: readonly string[] = [GOLEM]) => {
    const g = scenario()
      .seat(0)
      .battlefield(BOT, { counters: { '+1/+1': 2 } })
      .battlefield(...extra, 'Mountain')
      .hand(BOLT)
      .build();
    g.act(0).cast(BOLT, { targets: [BOT], pay: true });
    g.passAll();
    return g;
  };

  test('accepting puts a counter for each one it had on an artifact creature', () => {
    const g = dying();
    settle(g, { target: GOLEM, accept: true });
    g.expect.counters(GOLEM, { '+1/+1': 2 });
    g.expect.invariants();
  });

  test('declining puts none', () => {
    const g = dying();
    settle(g, { target: GOLEM, accept: false });
    g.expect.counters(GOLEM, {});
  });

  test('a creature that is not an artifact is not a target', () => {
    const g = dying([BEARS]);
    // No legal target: accepting changes nothing.
    settle(g, { accept: true });
    g.expect.counters(BEARS, {});
  });
});
