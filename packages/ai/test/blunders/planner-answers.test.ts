// Blunder suite, the turn planner against the answers that hurt its plan (issue 1152, steps 2 to 4):
// - at a table of three, an opponent whose deck is mostly pump tricks and holds a few Counterspells: the agent has no
//   creature in play, so a trick cannot hurt it, and the planner must ask about the counterspell, the answer that hurts
//   the big spell it is about to cast, though the trick is likelier;
// - the agent's only removal spell and an opponent with a 1/1 in play and a deck of 5/5s it can cast next turn: the
//   removal is kept for the creature it will answer, not spent on the 1/1. Main kept it already (its removal rule
//   waits for a target worth it); these cases guard that the score of a kept removal (step 4) does not change that,
//   and the control that the score does not make the agent hold removal for nothing.
//
// Each case has its control: the same position without the answer (or without the late threat), where the agent takes
// the other line. The suite's convention (see profile.test.ts): a case the agent gets wrong today is `test.fails`.
import type { CardDefinition } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { creature } from '../heuristic-helpers';
import { playUntilPass } from './drive';

const V1 = 'SYNTHETIC Vanilla 1/1';
const V3 = 'SYNTHETIC Vanilla 3/3';
const V5 = 'SYNTHETIC Vanilla 5/5';
const GROWTH = 'SYNTHETIC Growth Spurt';

/** An 8/8 for {7}: a SYNTHETIC test card. */
const TITAN: CardDefinition = creature('SYNTHETIC Titan 8/8', 8, 8, [], { cost: ['7'] });
/** A 4/4 for {4}: a SYNTHETIC test card. */
const FOUR: CardDefinition = creature('SYNTHETIC Brute 4/4', 4, 4, [], { cost: ['4'] });

const forests = (n: number): string[] => Array.from({ length: n }, () => 'Forest');

/**
 * Three seats; seat 0 in its first main phase with an 8/8, a 4/4 and a 3/3 in hand, seven Forests and no creature.
 * Seat 1 has an open Forest and two open Islands, and a deck of pump tricks with `counters` Counterspells; seat 2 has
 * lands only.
 */
function tricksAndCounters(counters: number): ScenarioGame {
  let b = scenario({ seats: 3 })
    .define(TITAN)
    .define(FOUR)
    .seat(0)
    .hand(TITAN.name, FOUR.name, V3)
    .battlefield(...forests(7))
    .landsPlayed(1)
    .library('Forest', { count: 10 })
    .seat(1)
    .battlefield('Forest', 'Island', 'Island')
    .hand('Forest', { count: 4 })
    .library(GROWTH, { count: 24 });
  if (counters > 0) b = b.library('Counterspell', { count: counters });
  return b
    .library('Island', { count: 6 })
    .seat(2)
    .battlefield('Forest', 'Forest', 'Forest')
    .hand('Forest', { count: 4 })
    .library('Forest', { count: 20 })
    .at('precombatMain', { active: 0 })
    .build();
}

describe('the counterspell that hurts the plan, not the likelier trick that cannot (step 2)', () => {
  test('at a table of three, the 8/8 is not tapped out for into a likely Counterspell', async () => {
    // Wrong to cast the 8/8 here: the planner asked only about the pump trick (likelier), which cannot hurt a player
    // with no creature in play, and never about the Counterspell that takes the whole turn.
    const { cast } = await playUntilPass(tricksAndCounters(5), 0);
    expect(cast).not.toContain(TITAN.name);
    expect(cast.length).toBeGreaterThan(0);
  }, 60_000);

  test('control: with no counterspell in the deck, the 8/8 is cast', async () => {
    expect((await playUntilPass(tricksAndCounters(0), 0)).cast).toContain(TITAN.name);
  }, 60_000);
});

/**
 * Seat 0 in its first main phase with one Murder and three open Swamps; seat 1 has a 1/1 in play, five lands, and a
 * deck of `deck` (5/5s that it can cast on its next turn, or lands).
 */
function heldMurder(deck: string, seats = 2): ScenarioGame {
  let b = scenario({ seats })
    .seat(0)
    .hand('Murder')
    .battlefield('Swamp', 'Swamp', 'Swamp')
    .landsPlayed(1)
    .library('Swamp', { count: 10 })
    .seat(1)
    .battlefield(V1, 'Forest', 'Forest', 'Forest', 'Forest', 'Forest')
    .hand(deck, { count: 3 })
    .library(deck, { count: 20 });
  if (seats === 3) b = b.seat(2).battlefield('Forest', 'Forest').library('Forest', { count: 20 });
  return b.at('precombatMain', { active: 0 }).build();
}

describe('removal kept for the creature the opponent will cast (step 4)', () => {
  test('the only Murder is not spent on a 1/1 when the opponent will cast a 5/5 next turn', async () => {
    // The 5/5 the opponent casts on its turn would then have no answer.
    const { cast } = await playUntilPass(heldMurder(V5), 0);
    expect(cast).not.toContain('Murder');
  }, 60_000);

  test('at a table of three, the same', async () => {
    const { cast } = await playUntilPass(heldMurder(V5, 3), 0);
    expect(cast).not.toContain('Murder');
  }, 60_000);

  test('control: with only lands in its deck, the 1/1 is worth the Murder', async () => {
    expect((await playUntilPass(heldMurder('Forest'), 0)).cast).toContain('Murder');
  }, 60_000);
});
