// Blunder suite (issue 1084), attacks into a blocker that wins: the agent expects each opponent to make its best block, whatever it
// has seen that player do. It once weighed a player that blocks well against one that lets creatures through, half and half before
// it had seen a block, and sent its 5/5 commander into an untapped 7/7.
//
// Convention of the blunder suite: a case the agent gets right today is a plain `test`; a case it gets
// wrong today is `test.fails` with a one-line comment saying what it does instead. A case is never weakened to make it pass.
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { askHeuristic, creature } from '../heuristic-helpers';
import { blunderAgent } from './drive';

const RAIDER = creature('SYNTHETIC Raider', 5, 5);
const OUTRIDER = creature('SYNTHETIC Outrider', 5, 5);
const GUARD = creature('SYNTHETIC Guard', 7, 7);
const LIBRARY = { count: 30 } as const;

/** Seat 0 may attack with its 5/5 commander and another 5/5; each seat of `guarded` has an untapped 7/7. */
function board(guarded: readonly (1 | 2)[]): ScenarioGame {
  const b = scenario({ seats: 3 }).define(RAIDER).define(OUTRIDER).define(GUARD);
  b.seat(0)
    .battlefield(RAIDER.name, { commander: true })
    .battlefield(OUTRIDER.name)
    .library('Island', LIBRARY);
  for (const seat of [1, 2] as const) {
    b.seat(seat).life(24).library('Island', LIBRARY);
    if (guarded.includes(seat)) b.battlefield(GUARD.name);
  }
  const g = b.at('precombatMain', { active: 0 }).build();
  g.advanceTo('declareAttackers', { attack: false });
  return g;
}

describe('an attack into a bigger untapped blocker', () => {
  test('stays home when every opponent has one', async () => {
    // It once sent both, the commander to die to the 7/7, on an even chance that the player would not block.
    const action = await askHeuristic(board([1, 2]), blunderAgent());
    expect(action).toEqual({ kind: 'declareAttackers', attacks: [] });
  });

  test('attacks when nothing can block', async () => {
    // The exception: with no blocker the damage is free.
    const action = await askHeuristic(board([]), blunderAgent());
    expect(action).toMatchObject({ kind: 'declareAttackers', attacks: { length: 2 } });
  });
});
