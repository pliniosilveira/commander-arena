// The escalation rule's lethal test (`plan-escalation.ts`), tightened after the owner's three-player game where the
// old rule ("some side's total power reaches some player's life") sent nine plans in a row to Opus. Scenario DSL.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { burnInHand, escalationFor, facesLethal, lethalOnBoard } from '../src/plan-escalation';

const V5 = 'SYNTHETIC Vanilla 5/5';
const V3 = 'SYNTHETIC Vanilla 3/3';
const V2 = 'SYNTHETIC Vanilla 2/2';
const BOLT = 'Lightning Bolt';

describe('the seat can deal lethal', () => {
  test('its attackers reach an opponent with no blocker', () => {
    const g = scenario().seat(0).battlefield(V5).seat(1).life(5).at('precombatMain').build();
    expect(lethalOnBoard(g.view(0))).toContain('you can deal 5 to seat 1');
  });

  test('a blocker that stops the attacker puts it out of range', () => {
    const g = scenario()
      .seat(0)
      .battlefield(V5)
      .seat(1)
      .life(5)
      .battlefield(V2)
      .at('precombatMain')
      .build();
    expect(lethalOnBoard(g.view(0))).toBeNull();
  });

  test('a direct-damage spell it can pay for counts', () => {
    const g = scenario()
      .seat(0)
      .hand(BOLT)
      .battlefield('Mountain')
      .seat(1)
      .life(3)
      .battlefield(V2)
      .at('precombatMain')
      .build();
    expect(burnInHand(g.view(0))).toBe(3);
    expect(lethalOnBoard(g.view(0))).toContain('you can deal 3 to seat 1');
  });

  test('a spell it cannot pay for does not', () => {
    const g = scenario()
      .seat(0)
      .hand(BOLT)
      .battlefield('Forest')
      .seat(1)
      .life(3)
      .at('precombatMain')
      .build();
    expect(burnInHand(g.view(0))).toBe(0);
    expect(lethalOnBoard(g.view(0))).toBeNull();
  });
});

describe('the seat faces lethal', () => {
  test("the opponents' creatures get past its blockers to its life", () => {
    const g = scenario()
      .seat(0)
      .life(3)
      .battlefield(V2)
      .seat(1)
      .battlefield(V3, V3)
      .at('precombatMain')
      .build();
    expect(facesLethal(g.view(0))).toBe(true);
    expect(lethalOnBoard(g.view(0))).toContain('can deal 3 to you');
  });

  test('enough untapped blockers keep it out of range', () => {
    const g = scenario()
      .seat(0)
      .life(3)
      .battlefield(V2, V2)
      .seat(1)
      .battlefield(V3, V3)
      .at('precombatMain')
      .build();
    expect(facesLethal(g.view(0))).toBe(false);
    expect(lethalOnBoard(g.view(0))).toBeNull();
  });
});

describe('a low life total alone is not lethal', () => {
  test('three players, everyone low, nobody in range: no escalation', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .life(4)
      .battlefield(V2)
      .seat(1)
      .life(2)
      .battlefield(V2)
      .seat(2)
      .life(3)
      .battlefield(V2)
      .at('precombatMain')
      .build();
    // Seat 0's 2/2 is blocked by either opponent's 2/2; the two 2/2s that could attack seat 0 meet its blocker.
    expect(lethalOnBoard(g.view(0))).toBeNull();
    expect(escalationFor(0, g.view(0))).toBeNull();
    // Two failed plans in a row still escalate.
    expect(escalationFor(2, g.view(0))).toContain('could not be used');
  });
});
