// The turn planner against the opponents' best answers (issue 1152): what the agent's turn exposes picks the threats
// it asks about (step 2), each threat scenario carries the answer it dealt and its chance (step 1), the holder uses that
// answer at its most damaging moment in the play-out (step 3), the removal the agent keeps counts for the creature it
// will answer (step 4), and the opponents play only what touches the agent (step 5).
import {
  type Action,
  createRng,
  determinize,
  type GameState,
  type GameView,
  getView,
  type ObjectId,
  type SeatId,
} from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { BestAnswer } from '../src/heuristic-best-answer';
import { DIRECT, NO_BUDGET } from '../src/heuristic-budget';
import { exposureOf, FULL_EXPOSURE } from '../src/heuristic-exposure';
import { heldAnswers } from '../src/heuristic-plan-score';
import { type Line, type PlayContext, playLine, type SimAgents } from '../src/heuristic-plan-sim';
import type { Answer } from '../src/heuristic-plan-types';
import { PlanCounter } from '../src/heuristic-plan-work';
import { scenariosOf } from '../src/heuristic-threats';
import { HeuristicAgent } from '../src/index';
import { DEFAULT_WEIGHTS } from '../src/weights';

const BEARS = 'Grizzly Bears';
const GROWTH = 'SYNTHETIC Growth Spurt';

const agents: SimAgents = {
  start: () => {
    const inner = new Map<SeatId, HeuristicAgent>();
    return (seat) => {
      const agent = inner.get(seat) ?? new HeuristicAgent({ seed: 7919 + seat });
      inner.set(seat, agent);
      return (view: GameView) => agent.decisionHandlers(view);
    };
  },
};

const context = (answer: Answer | null = null): PlayContext => ({
  agents,
  budget: NO_BUDGET,
  weights: DEFAULT_WEIGHTS,
  work: new PlanCounter(DIRECT),
  answer,
});

/** The id of the first card named `name` in `seat`'s hand. */
function inHand(state: GameState, seat: SeatId, name: string): ObjectId {
  const hand = getView(state, seat).seats.find((s) => s.id === seat)?.hand ?? [];
  const id = hand.find((o) => o.name === name)?.id;
  if (id === undefined) throw new Error(`${name} is not in the hand of seat ${seat}`);
  return id;
}

/** The castSpell action of the card `object` at the pending priority decision. */
function castOf(state: GameState, object: ObjectId): Action {
  const d = state.pending;
  const cast =
    d?.kind === 'priority'
      ? d.options.find((o) => o.kind === 'castSpell' && o.object === object)
      : undefined;
  if (cast === undefined) throw new Error(`no cast of ${object}`);
  return cast as Action;
}

/** A line that casts `cast` in the first main phase and passes the rest of the turn. */
const casting = (cast: Action): Line => ({
  label: 'cast',
  acts: { main1: [cast] },
  rest: { main1: 'pass', main2: 'pass' },
  holdRemoval: [],
  reserve: null,
});

const bearsOf = (state: GameState, seat: SeatId): number =>
  getView(state, seat).battlefield.filter((o) => o.name === BEARS && o.controller === seat).length;

/**
 * Seat 0 in its first main phase with Grizzly Bears in hand and three Forests; seat 1 with a Counterspell in hand
 * and two open Islands. With `third`, a seat 2 with `third` Grizzly Bears on its battlefield.
 */
function counterPosition(third?: number): ScenarioGame {
  let b = scenario({ seats: third === undefined ? 2 : 3 })
    .seat(0)
    .hand(BEARS)
    .battlefield('Forest', 'Forest', 'Forest')
    .landsPlayed(1)
    .library('Forest', { count: 10 })
    .seat(1)
    .hand('Counterspell')
    .battlefield('Island', 'Island')
    .library('Island', { count: 10 });
  if (third !== undefined) {
    b = b.seat(2).library('Forest', { count: 10 });
    for (let i = 0; i < third; i += 1) b = b.battlefield(BEARS);
  }
  return b.at('precombatMain', { active: 0 }).build();
}

describe('what the turn exposes (step 2)', () => {
  test('no creature and nothing to cast: no trick, removal, wipe or counter is worth a scenario', () => {
    const g = scenario()
      .seat(0)
      .battlefield('Forest')
      .library('Forest', { count: 5 })
      .seat(1)
      .library('Island', { count: 5 })
      .at('precombatMain', { active: 0 })
      .build();
    const e = exposureOf(g.view(0), DEFAULT_WEIGHTS);
    expect(e).toMatchObject({ counter: 0, trick: 0, removal: 0, wipe: 0, threat: 1, flash: 1 });
  });

  test('a creature it can cast is exposed to a counterspell and removal; one in play to a trick', () => {
    const g = counterPosition();
    const e = exposureOf(g.view(0), DEFAULT_WEIGHTS);
    expect(e.counter).toBeGreaterThan(0);
    expect(e.removal).toBeGreaterThan(0);
    expect(e.trick).toBe(0);
    const inPlay = scenario()
      .seat(0)
      .battlefield(BEARS, 'Forest')
      .library('Forest', { count: 5 })
      .seat(1)
      .library('Island', { count: 5 })
      .at('precombatMain', { active: 0 })
      .build();
    expect(exposureOf(inPlay.view(0), DEFAULT_WEIGHTS).trick).toBeGreaterThan(0);
  });

  test('a pump trick in the deck gets no scenario when the agent has no creature in play', () => {
    const g = scenario()
      .seat(0)
      .hand(BEARS)
      .battlefield('Forest', 'Forest', 'Forest')
      .landsPlayed(1)
      .library('Forest', { count: 10 })
      .seat(1)
      .hand('Forest', { count: 4 })
      .battlefield('Forest', 'Island', 'Island')
      .library(GROWTH, { count: 20 })
      .library('Counterspell', { count: 3 })
      .library('Forest', { count: 10 })
      .at('precombatMain', { active: 0 })
      .build();
    const sample = determinize(g.state, 0, createRng(3));
    const view = g.view(0);
    const labels = (e = FULL_EXPOSURE) =>
      scenariosOf(view, sample, DEFAULT_WEIGHTS, getView, e).map((s) => s.label);
    // Every category counted alike: the likelier trick comes before the counterspell.
    expect(labels()).toEqual(['base', 'trick@1', 'counter@1']);
    // What the turn exposes: the Bears it casts can be countered, and nothing of it can be pumped against.
    expect(labels(exposureOf(view, DEFAULT_WEIGHTS))).toEqual(['base', 'counter@1']);
  });
});

describe("the holder's best answer in a play-out (steps 3 and 5)", () => {
  test('the Counterspell the scenario dealt counters the spell the line casts', () => {
    const g = counterPosition();
    const line = casting(castOf(g.state, inHand(g.state, 0, BEARS)));
    const answer: Answer = {
      seat: 1,
      object: inHand(g.state, 1, 'Counterspell'),
      kind: 'counter',
    };
    const answered = playLine(g.state, 0, line, context(answer), false);
    if (answered === null) throw new Error('the play-out was dropped');
    expect(bearsOf(answered.end, 0)).toBe(0);
    // The base scenario holds no answer: the opponents play only their quick casting rule, and the Bears resolve.
    const base = playLine(g.state, 0, line, context(), false);
    if (base === null) throw new Error('the play-out was dropped');
    expect(bearsOf(base.end, 0)).toBe(1);
  });

  test('at a table of three, the answer is kept for the opponent who is the bigger danger', () => {
    /** The decision of seat 1 with the agent's Bears on the stack, and the holder's best answer to it. */
    const answerTo = (g: ScenarioGame): Action | null => {
      const answer: Answer = {
        seat: 1,
        object: inHand(g.state, 1, 'Counterspell'),
        kind: 'counter',
      };
      g.act(0).cast(BEARS, { pay: true });
      g.act(0).pass();
      const d = g.state.pending;
      if (d === null || d.seat !== 1) throw new Error('seat 1 should hold priority');
      return new BestAnswer(answer, 0, DEFAULT_WEIGHTS).decide(g.state, d, DIRECT);
    };
    // Seat 2's four Bears make it the bigger danger to seat 1: the Counterspell is kept.
    expect(answerTo(counterPosition(4))).toBeNull();
    // Control: at the same table with seat 2's board empty, the agent is the danger and the Bears are countered.
    expect(answerTo(counterPosition(0))?.kind).toBe('castSpell');
    // With two seats the same answer is used on the agent.
    expect(answerTo(counterPosition())?.kind).toBe('castSpell');
  });
});

describe('the removal the agent keeps (step 4)', () => {
  test('counts for the best creature it would take, and for nothing with no target', () => {
    const withTarget = scenario()
      .seat(0)
      .hand('Murder')
      .battlefield('Swamp', 'Swamp', 'Swamp')
      .library('Swamp', { count: 5 })
      .seat(1)
      .battlefield(BEARS)
      .library('Forest', { count: 5 })
      .at('precombatMain', { active: 0 })
      .build();
    expect(heldAnswers(withTarget.view(0), 0, DEFAULT_WEIGHTS)).toBeGreaterThan(0);
    const none = scenario()
      .seat(0)
      .hand('Murder')
      .battlefield('Swamp', 'Swamp', 'Swamp')
      .library('Swamp', { count: 5 })
      .seat(1)
      .library('Forest', { count: 5 })
      .at('precombatMain', { active: 0 })
      .build();
    expect(heldAnswers(none.view(0), 0, DEFAULT_WEIGHTS)).toBe(0);
  });
});
