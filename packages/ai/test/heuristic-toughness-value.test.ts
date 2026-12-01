// What the board evaluator gives toughness (`creatureTerms`, `evaluate.ts`, issue 624). Toughness is a creature's
// worth as a blocker and a survivor: past what blocking and surviving need it is worth little, so trading a high life
// total for a 0-power creature's toughness ranks as the loss it is, while the same trade at low life stays a gain.
// A creature that assigns combat damage equal to its toughness (CR 510.1a) uses all of it, so it keeps its value.
import {
  type GameView,
  handleDecision,
  type ObjectView,
  type PendingDecision,
  type PriorityDecision,
} from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { createCasualHandlers } from '../src/casual-agent';
import { creatureValue } from '../src/evaluate';
import { rankActivations } from '../src/heuristic-activations';
import { NO_BUDGET } from '../src/heuristic-budget';
import { DEFAULT_WEIGHTS, withWeights } from '../src/weights';
import { LIFE_TREE, TOUGH_HIDE } from './blunders/cards';

/**
 * The gain the ranking gives the Life Tree's exchange: seat 0 in its precombat main phase at `life` with the Tree
 * untapped and nothing in hand, the opponent at 40 with no creature; the position is its own sample.
 */
function treeGain(life: number): number | null {
  const g = scenario()
    .define(LIFE_TREE)
    .seat(0)
    .life(life)
    .battlefield(LIFE_TREE.name, 'Island')
    .landsPlayed(1)
    .library('Island', { count: 10 })
    .seat(1)
    .library('Island', { count: 10 })
    .at('precombatMain', { active: 0 })
    .build();
  const view = g.view(0);
  const think = {
    budget: NO_BUDGET,
    weights: DEFAULT_WEIGHTS,
    draw: () => 0,
    sample: () => g.state,
  };
  const answer = (v: GameView, p: PendingDecision) =>
    handleDecision(
      p,
      createCasualHandlers(v, () => 0),
    );
  const ranked = rankActivations(view, view.pending as PriorityDecision, think, answer);
  return ranked.find((r) => r.action.object === g.id(LIFE_TREE.name))?.gain ?? null;
}

/** A creature as the evaluator reads it: untapped, not sick, no keywords, no damage. */
function body(power: number, toughness: number, extra: Partial<ObjectView> = {}): ObjectView {
  return {
    name: 'SYNTHETIC body',
    power,
    toughness,
    damage: 0,
    tapped: false,
    summoningSick: false,
    isToken: false,
    keywords: [],
    types: ['creature'],
    ...extra,
  } as ObjectView;
}

describe('toughness past what blocking needs is worth little', () => {
  test('swapping 38 life for 13 toughness ranks below passing', () => {
    const gain = treeGain(38);
    expect(gain).not.toBeNull();
    expect(gain ?? 0).toBeLessThan(0);
  });

  test('swapping 35 life for 13 toughness ranks below passing', () => {
    expect(treeGain(35) ?? 0).toBeLessThan(0);
  });

  test('swapping 3 life for 13 toughness is still worth doing', () => {
    expect(treeGain(3) ?? 0).toBeGreaterThan(DEFAULT_WEIGHTS.main.trickMargin);
  });

  test('a normal creature keeps the blocking value of its toughness', () => {
    // A 2/4 is worth more than a 2/2 by the full linear value of two points of toughness.
    const w = DEFAULT_WEIGHTS.evaluator;
    expect(creatureValue(body(2, 4)) - creatureValue(body(2, 2))).toBeCloseTo(2 * w.bodyToughness);
    expect(creatureValue(body(3, 5)) - creatureValue(body(3, 1))).toBeCloseTo(4 * w.bodyToughness);
  });

  test('toughness past the knee adds less than toughness below it', () => {
    const below = creatureValue(body(0, 4)) - creatureValue(body(0, 3));
    const past = creatureValue(body(0, 30)) - creatureValue(body(0, 29));
    expect(past).toBeLessThan(below / 2);
  });

  test('withWeights takes the knee and the value past it', () => {
    const linear = withWeights({ evaluator: { toughnessKnee: 100, toughnessPast: 0 } });
    const w = linear.evaluator;
    expect(creatureValue(body(0, 30), linear) - creatureValue(body(0, 13), linear)).toBeCloseTo(
      17 * w.bodyToughness,
    );
    const flat = withWeights({ evaluator: { toughnessKnee: 2, toughnessPast: 0 } });
    expect(creatureValue(body(0, 30), flat)).toBeCloseTo(creatureValue(body(0, 2), flat));
  });

  test('a creature that assigns combat damage by toughness keeps all of it', () => {
    const w = DEFAULT_WEIGHTS.evaluator;
    const byToughness = { restrictions: ['assignsDamageByToughness'] } as Partial<ObjectView>;
    expect(
      creatureValue(body(0, 30, byToughness)) - creatureValue(body(0, 13, byToughness)),
    ).toBeCloseTo(17 * w.bodyToughness);
  });

  test('the view shows a static that assigns damage by toughness, and the Tree keeps its toughness', () => {
    const g = scenario()
      .define(LIFE_TREE)
      .define(TOUGH_HIDE)
      .seat(0)
      .battlefield(LIFE_TREE.name, TOUGH_HIDE.name)
      .seat(1)
      .at('precombatMain', { active: 0 })
      .build();
    const tree = g.view(0).battlefield.find((o) => o.name === LIFE_TREE.name);
    expect(tree?.restrictions).toContain('assignsDamageByToughness');
    const w = DEFAULT_WEIGHTS.evaluator;
    expect(tree === undefined ? 0 : creatureValue(tree)).toBeCloseTo(
      w.bodyBase + 13 * w.bodyToughness,
    );
  });
});
