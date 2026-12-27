// Wyll's Reversal (CR 115.7d, 706.2, 707.10): a die result raised by the greatest power, new targets, and on 15+ a copy with its own new targets.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { creature, real, settle, spell } from './convert-2500-g2-helpers';

const REVERSAL = real("Wyll's Reversal");
const bolt = spell('Jolt', '~ deals 3 damage to target player or planeswalker.', '{R}');
const giant = creature('Giant', '', 20, 20);

const board = (withGiant: boolean) => {
  let builder = scenario({ seats: 3, seed: 3 });
  for (const card of [REVERSAL, bolt, giant]) builder = builder.define(card);
  const g = builder
    .seat(0)
    .battlefield('Mountain', 'Mountain', 'Mountain', ...(withGiant ? [giant.name] : []))
    .hand(REVERSAL.name)
    .library('Plains', 'Plains')
    .seat(1)
    .battlefield('Mountain')
    .hand(bolt.name)
    .library('Plains', 'Plains')
    .seat(2)
    .library('Plains', 'Plains')
    .at('precombatMain', { active: 1, turn: 3 })
    .build();
  g.act(1).cast(bolt.name, { targets: [{ player: 0 }], pay: true });
  g.act(1).pass();
  g.act(2).pass();
  g.act(0).cast(REVERSAL.name, { targets: [bolt.name], pay: true });
  return g;
};

/** Answers every new-target question with the player seat 2 and passes until the stack is empty. */
const resolveToSeat2 = (g: ReturnType<typeof board>) => {
  for (let i = 0; i < 30; i += 1) {
    const d = g.state.pending;
    if (d?.kind === 'targets') g.act(d.seat).chooseTargets({ player: 2 });
    else if (d?.kind === 'priority' && g.state.stack.length > 0) g.act(d.seat).pass();
    else return;
  }
};

describe("Wyll's Reversal", () => {
  test('a result of 15 or more gives new targets and a copy with new targets (CR 706.2, 707.10)', () => {
    const g = board(true);
    resolveToSeat2(g);
    settle(g);
    g.expect.life(0, 40);
    // The original and the copy each deal 3 to the player chosen.
    g.expect.life(2, 34);
    g.expect.invariants();
  });

  test('a result below 15 only changes the targets', () => {
    const g = board(false);
    resolveToSeat2(g);
    g.expect.life(0, 40);
    g.expect.life(2, 37);
    g.expect.invariants();
  });
});
