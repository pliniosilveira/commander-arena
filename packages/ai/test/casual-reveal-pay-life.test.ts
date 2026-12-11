// CasualAgent and "that player may pay life equal to that card's mana value. If they do, exile that card. Otherwise, put it into your hand." (`revealTopPayLife`, CR 119.4): the
// opponent asked pays when its life stays well above `PAY_LIFE_ABOVE`, and declines when paying would leave it low; the question is the engine's `mayPay` confirmation. The card is
// SYNTHETIC (engine fixture `synthetic-reveal-pay-life.ts`).
import { type Action, syntheticCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent } from '../src/index';
import { CTX } from './helpers';

const TOLL = 'SYNTHETIC Reveal Toll';

function board(opponentLife: number): ScenarioGame {
  const g = scenario({ seats: 3 })
    .define(syntheticCard(TOLL))
    .seat(0)
    .library('Serra Angel', 'Plains', 'Plains')
    .battlefield(TOLL)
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

describe('pay life to exile the revealed card', () => {
  test('with plenty of life it pays', async () => {
    const g = board(30);
    g.expect.pending('confirmOptional', 1);
    expect(await answer(g)).toEqual({ kind: 'acceptOptional' });
  });

  test('with a low life total it declines', async () => {
    const g = board(12);
    g.expect.pending('confirmOptional', 1);
    expect(await answer(g)).toEqual({ kind: 'declineOptional' });
  });
});
