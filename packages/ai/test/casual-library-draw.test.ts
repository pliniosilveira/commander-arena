// CasualAgent and "For each of those cards, pay 4 life or put the card on top of your library" (`payLifeOrPutOnTop`, CR 119.4, 401.4): the question is the engine's `mayPay` confirmation
// naming the card. The agent pays when its life stays well above `PAY_LIFE_ABOVE` and the card is a spell, declines to pay for a land when it has plenty, and declines when paying would leave
// it low; the cards it chooses (`handChoice`) are among the ones drawn this turn. The card is SYNTHETIC (engine fixture `synthetic-library-draw.ts`).
import { type Action, syntheticCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent } from '../src/index';
import { CTX } from './helpers';

const LIBRARY = 'SYNTHETIC Library Draw';

function board(life: number, lands: number, first: string, second: string): ScenarioGame {
  const g = scenario()
    .define(syntheticCard(LIBRARY))
    .seat(0)
    .life(life)
    .battlefield(LIBRARY, ...Array.from({ length: lands }, () => 'Forest'))
    .library(first, second, 'Serra Angel', 'Forest', 'Forest')
    .seat(1)
    .library('Plains', 'Plains')
    .at('postcombatMain', { active: 1, turn: 2 })
    .build();
  g.advanceTo('draw', { turn: 'next' });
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

/** Plays the whole trigger as the agent does, asking it every question; returns the answers to the payments. */
async function play(g: ScenarioGame): Promise<Action[]> {
  const payments: Action[] = [];
  g.expect.pending('confirmOptional', 0);
  g.act(0).accept();
  g.expect.pending('chooseCards', 0);
  g.choose(0, await answer(g));
  while (g.state.pending?.kind === 'confirmOptional') {
    const action = await answer(g);
    payments.push(action);
    g.choose(0, action);
  }
  return payments;
}

describe('pay 4 life to keep a card, or put it back', () => {
  test('with plenty of life it pays for spells', async () => {
    const g = board(30, 3, 'Grizzly Bears', 'Lightning Bolt');
    const payments = await play(g);
    expect(payments).toEqual([{ kind: 'acceptOptional' }, { kind: 'acceptOptional' }]);
    g.expect.life(0, 22);
    g.expect.invariants();
  });

  test('with a low life total it pays nothing and puts both cards back', async () => {
    const g = board(12, 3, 'Grizzly Bears', 'Lightning Bolt');
    const payments = await play(g);
    expect(payments).toEqual([{ kind: 'declineOptional' }, { kind: 'declineOptional' }]);
    g.expect.life(0, 12);
    g.expect.handSize(0, 1);
  });

  test('it does not pay for a land when it has five lands already', async () => {
    const g = board(30, 5, 'Forest', 'Forest');
    const payments = await play(g);
    expect(payments.length).toBeGreaterThan(0);
    expect(payments.every((a) => a.kind === 'declineOptional')).toBe(true);
  });
});
