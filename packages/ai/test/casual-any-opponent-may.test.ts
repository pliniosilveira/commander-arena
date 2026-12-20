// CasualAgent and "Any opponent may have you put that card into your graveyard. If a player does, this deals damage to that player equal to that card's mana value." (Sin Prodder,
// `revealTopAnyOpponentMay`, CR 608.2d): the opponent asked denies the card when it is cheap (a land always, a mana value of 3 or less while it keeps 10 life), and lets the other player
// keep it otherwise. The card is SYNTHETIC (engine fixture `synthetic-reveal-pay-life.ts`).
import { type Action, syntheticCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent } from '../src/index';
import { CTX } from './helpers';

const GOAD = 'SYNTHETIC Sin Goad';

function board(top: string, opponentLife = 40): ScenarioGame {
  const g = scenario({ seats: 3 })
    .define(syntheticCard(GOAD))
    .seat(0)
    .library(top, 'Plains', 'Plains')
    .battlefield(GOAD)
    .seat(1)
    .life(opponentLife)
    .library('Plains', 'Plains')
    .seat(2)
    .library('Plains', 'Plains')
    .at('postcombatMain', { active: 2, turn: 2 })
    .build();
  g.advanceTo('upkeep', { turn: 'next' });
  g.passAll();
  return g;
}

async function answer(g: ScenarioGame): Promise<Action> {
  const decision = g.state.pending;
  if (decision === null) throw new Error('nothing is pending');
  const view = g.view(decision.seat);
  if (view.pending === null) throw new Error('the seat does not see its decision');
  const action = await new CasualAgent({ seed: 1 }).decide(view, view.pending, CTX);
  expect(JSON.stringify(g.legalActions(decision.seat))).toContain(JSON.stringify(action));
  return action;
}

describe('deny the revealed card for damage', () => {
  test('a land costs nothing: denied', async () => {
    const g = board('Plains');
    g.expect.pending('confirmOptional', 1);
    expect(await answer(g)).toEqual({ kind: 'acceptOptional' });
  });

  test('a cheap card with plenty of life: denied', async () => {
    const g = board('Grizzly Bears');
    expect(await answer(g)).toEqual({ kind: 'acceptOptional' });
  });

  test('a cheap card at a low life total: kept by the other player', async () => {
    const g = board('Grizzly Bears', 11);
    expect(await answer(g)).toEqual({ kind: 'declineOptional' });
  });

  test('an expensive card: kept by the other player, and the next opponent is asked', async () => {
    const g = board('Serra Angel');
    g.expect.pending('confirmOptional', 1);
    const first = await answer(g);
    expect(first).toEqual({ kind: 'declineOptional' });
    g.act(1).decline();
    g.expect.pending('confirmOptional', 2);
    expect(await answer(g)).toEqual({ kind: 'declineOptional' });
  });
});
