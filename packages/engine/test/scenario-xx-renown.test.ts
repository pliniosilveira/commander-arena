// Renown (CR 702.112a, 702.112b): "When this creature deals combat damage to a player, if it isn't
// renowned, put N +1/+1 counters on it and it becomes renowned."
// Pins: CR 702.112a (combat damage to a player, the counters, once), CR 702.112b (renowned is a
// designation that lasts while the permanent stays on the battlefield), CR 603.4 (the intervening
// "if" is checked as it triggers and as it resolves, so a second instance finds it renowned),
// CR 702.112a (a blocked creature that damages only the blocker is not renowned), "becomes renowned"
// (CR 603.2) and "as long as this creature is renowned" (CR 611.3a).
// Cards are SYNTHETIC (src/cards/fixtures/synthetic-keyword-batch.ts) or real fixtures.
import { describe, test } from 'vitest';
import { type ScenarioGame, scenario } from '../src/testing/index';

const KNIGHT = 'SYNTHETIC Renown Knight'; // 2/2, renown 1
const SQUIRE = 'SYNTHETIC Renown Squire'; // 1/1, renown 2; draws when renowned; flying while renowned
const DOUBLE = 'SYNTHETIC Double Renown Knight'; // 1/1, renown 1 and renown 2
const WALL = 'Wall of Stone'; // 0/8

const LIBRARY = ['Island', 'Island', 'Island', 'Island', 'Island'] as const;

/** Seat 1 has no creature, so nothing blocks; the trigger resolves as the step passes. */
function attackUnblocked(g: ScenarioGame, attacker: string, turn?: number): void {
  g.advanceTo('declareAttackers', { attack: false, ...(turn === undefined ? {} : { turn }) });
  g.act(0).attack([attacker]);
  g.advanceTo('postcombatMain');
}

function board(...cards: string[]): ScenarioGame {
  return scenario()
    .seat(0)
    .battlefield(...cards)
    .library(...LIBRARY)
    .seat(1)
    .library(...LIBRARY)
    .build();
}

const hasFlying = (g: ScenarioGame, name: string): boolean =>
  g.view(0).battlefield.some((o) => o.name === name && o.keywords.includes('flying'));

describe('CR 702.112a (Renown): the trigger', () => {
  test('combat damage to a player puts the counters on it and makes it renowned', () => {
    const g = board(KNIGHT);
    attackUnblocked(g, KNIGHT);
    g.expect.counters(KNIGHT, { '+1/+1': 1 });
    g.expect.pt(KNIGHT, 3, 3);
    g.expect.invariants();
  });

  test('a renowned creature gets no more counters from a second hit', () => {
    const g = board(KNIGHT);
    attackUnblocked(g, KNIGHT);
    attackUnblocked(g, KNIGHT, 5);
    g.expect.counters(KNIGHT, { '+1/+1': 1 });
  });

  test('a blocked creature that deals its damage to the blocker is not renowned', () => {
    const g = scenario()
      .seat(0)
      .battlefield(KNIGHT)
      .library(...LIBRARY)
      .seat(1)
      .battlefield(WALL)
      .library(...LIBRARY)
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack([KNIGHT]);
    g.advanceTo('declareBlockers', { block: false });
    g.act(1).declareBlockers([{ blocker: WALL, attacker: KNIGHT }]);
    g.advanceTo('postcombatMain');
    g.expect.counters(KNIGHT, {});
  });

  test('two instances: the one that resolves second finds it renowned already and does nothing (CR 603.4)', () => {
    const g = board(DOUBLE);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack([DOUBLE]);
    g.advanceTo('combatDamage');
    for (let i = 0; i < 10 && g.state.turn.step !== 'postcombatMain'; i += 1) {
      const d = g.state.pending;
      if (d?.kind === 'orderTriggers') {
        g.choose(d.seat, { kind: 'orderTriggers', order: d.triggers.map((_, n) => n) } as never);
      } else {
        g.pass();
      }
    }
    // Renown 1 (one counter) or renown 2 (two) resolved first, never both: 1/1 plus 1 or 2.
    const counters = g.object(DOUBLE).counters['+1/+1'] ?? 0;
    if (counters !== 1 && counters !== 2)
      throw new Error(`expected 1 or 2 counters, got ${counters}`);
    g.expect.invariants();
  });
});

describe('CR 702.112b (Renown): the designation', () => {
  test('"becomes renowned" triggers once, and "as long as it is renowned" starts to hold', () => {
    const g = board(SQUIRE);
    if (hasFlying(g, SQUIRE)) throw new Error('flying before it is renowned');
    attackUnblocked(g, SQUIRE);
    g.expect.counters(SQUIRE, { '+1/+1': 2 });
    g.expect.librarySize(0, LIBRARY.length - 1);
    if (!hasFlying(g, SQUIRE)) throw new Error('no flying once it is renowned');
    g.expect.invariants();
  });
});
