// "At the beginning of each player's upkeep, that player gains control of this enchantment. When you gain control of this enchantment from another player, choose a creature you control and an
// opponent. Flip a coin. If you lose the flip, that opponent gains control of that creature." (Risky Move): the `gainsControlOfThis` trigger. The card is SYNTHETIC
// (src/cards/fixtures/synthetic-coin.ts). Pins: CR 613.1b and 110.2 (control changes), CR 603.2 (the trigger), CR 705.2 (the flip). The CR text file was not in the worktree, so no rule was looked up.
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const MOVE = 'SYNTHETIC Coin Risky Move';
const BEARS = 'Grizzly Bears';
const GOBLIN = 'Raging Goblin';
const PLAINS = Array.from({ length: 12 }, () => 'Plains');

const game = (seed: number) =>
  scenario()
    .seed(seed)
    .seat(0)
    .library(...PLAINS)
    .battlefield(MOVE, BEARS)
    .seat(1)
    .library(...PLAINS)
    .battlefield(GOBLIN)
    .at('end', { active: 0 })
    .build();

describe('the card', () => {
  test('valid', () => {
    expect(validateCard(syntheticCard(MOVE))).toEqual([]);
  });
});

describe('the upkeep hand-over and the flip', () => {
  test('the enchantment changes hands, its new controller flips for a creature of theirs', () => {
    const outcomes = new Set<string>();
    for (let seed = 1; seed <= 24; seed += 1) {
      const g = game(seed);
      g.passAll(); // seat 1's upkeep: the first ability is on the stack
      expect(g.find({ name: MOVE, zone: 'battlefield', seat: 0 })).toHaveLength(1);
      g.passAll(); // it resolves: seat 1 controls the enchantment, its second ability triggers
      expect(g.find({ name: MOVE, zone: 'battlefield', seat: 1 })).toHaveLength(1);
      for (let i = 0; i < 8 && g.state.turn.step === 'upkeep'; i += 1) {
        const pending = g.state.pending;
        if (pending?.kind === 'chooseOption') g.act(pending.seat).chooseOption('Heads');
        else if (pending?.kind === 'choosePermanent') g.act(pending.seat).choosePermanents(GOBLIN);
        else g.passAll();
      }
      // Seat 1 controls the enchantment and flipped: the flip lost, its Goblin goes to the opponent, no other creature moves.
      const goblinStays = g.find({ name: GOBLIN, zone: 'battlefield', seat: 1 }).length === 1;
      const goblinMoved = g.find({ name: GOBLIN, zone: 'battlefield', seat: 0 }).length === 1;
      expect(goblinStays !== goblinMoved).toBe(true);
      expect(g.find({ name: BEARS, zone: 'battlefield', seat: 0 })).toHaveLength(1);
      outcomes.add(goblinMoved ? 'lost' : 'won');
      g.expect.invariants();
    }
    expect(outcomes.size).toBe(2);
  });
});
