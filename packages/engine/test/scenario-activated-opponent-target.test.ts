// "{T}: You choose target creature an opponent controls, and that opponent chooses target creature. Flip a coin. If you win the flip, destroy the creature you chose. If you lose the flip,
// destroy the creature your opponent chose." (Mogg Assassin): `TargetSpec.chosenByControllerOf`. The card is SYNTHETIC (src/cards/fixtures/synthetic-coin.ts).
// Pins: CR 601.2c and 602.2b (the targets are chosen as the ability is activated), CR 109.4 (the controller of the chosen creature chooses the second target), CR 705.2 (the flip),
// CR 608.2b (a target that is gone is not affected). The CR text file was not in the worktree, so no rule was looked up.
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const ASSASSIN = 'SYNTHETIC Coin Assassin';
const BEARS = 'Grizzly Bears';
const GOBLIN = 'Raging Goblin';
const PLAINS = Array.from({ length: 12 }, () => 'Plains');

const game = (seed: number) =>
  scenario()
    .seed(seed)
    .seat(0)
    .library(...PLAINS)
    .battlefield(ASSASSIN, GOBLIN)
    .seat(1)
    .library(...PLAINS)
    .battlefield(BEARS)
    .at('precombatMain', { active: 0 })
    .build();

describe('the card and the shape', () => {
  test('valid', () => {
    expect(validateCard(syntheticCard(ASSASSIN))).toEqual([]);
  });

  test('refused: a deferred slot that names no earlier slot, or is not one target', () => {
    const base = syntheticCard(ASSASSIN);
    const ability = base.faces[0]?.abilities[0] as unknown as { targets: object[] };
    const withSlot = (slot: Record<string, unknown>) =>
      ({
        ...base,
        faces: [
          {
            ...base.faces[0],
            abilities: [
              { ...ability, targets: [ability.targets[0], { ...ability.targets[1], ...slot }] },
            ],
          },
        ],
      }) as never;
    expect(validateCard(withSlot({ chosenByControllerOf: 't2' })).length).toBeGreaterThan(0);
    expect(validateCard(withSlot({ chosenByControllerOf: 't9' })).length).toBeGreaterThan(0);
    expect(validateCard(withSlot({ min: 0 })).length).toBeGreaterThan(0);
  });
});

describe('the activation', () => {
  test('the opponent chooses the second target; the flip destroys one of the two', () => {
    const outcomes = new Set<string>();
    for (let seed = 1; seed <= 24; seed += 1) {
      const g = game(seed);
      g.act(0).activate(ASSASSIN, { targets: [BEARS] });
      // The second target is chosen by the controller of the first.
      const pending = g.state.pending;
      if (pending?.kind !== 'targets') throw new Error(`expected a question, got ${pending?.kind}`);
      expect(pending.seat).toBe(1);
      expect(pending.forActivator).toBe(0);
      expect(pending.specs.map((s) => s.specId)).toEqual(['t2']);
      // The activator cannot take it back through the opponent's question.
      expect(g.legalActions(1).some((a) => a.kind === 'cancel')).toBe(false);
      g.act(1).chooseTargets(GOBLIN);
      g.passAll();
      // A flip: heads or tails is called by the activator, the coin decides; one of the two is destroyed.
      if (g.state.pending?.kind === 'chooseOption') g.act(0).chooseOption('Heads');
      g.passAll();
      const bearsGone = g.find({ name: BEARS, zone: 'graveyard' }).length > 0;
      const goblinGone = g.find({ name: GOBLIN, zone: 'graveyard' }).length > 0;
      expect(bearsGone !== goblinGone).toBe(true);
      outcomes.add(bearsGone ? 'mine' : 'theirs');
      g.expect.invariants();
    }
    expect(outcomes.size).toBe(2);
  });
});
