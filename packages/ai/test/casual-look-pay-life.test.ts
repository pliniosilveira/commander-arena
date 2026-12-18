// CasualAgent and "Look at the top five cards of your library. For each card, put that card into your graveyard unless you pay 2 life. Then put the rest into your hand" (`lookAtTop`
// with `take.payLife`, CR 119.4, 701.20e): the question is the `lookTake` choice with `lifePerCard`. The agent keeps the best cards while its life stays above `PAY_LIFE_ABOVE`, none of
// little worth, and everything useful when its life is high. The card is SYNTHETIC (engine fixture `synthetic-look-pay-life.ts`).
import { type Action, syntheticCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent } from '../src/index';
import { CTX } from './helpers';

const BARGAIN = 'SYNTHETIC Life Bargain';

function board(life: number, library: readonly string[]): ScenarioGame {
  const g = scenario()
    .define(syntheticCard(BARGAIN))
    .seat(0)
    .life(life)
    .hand(BARGAIN)
    .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp')
    .library(...library)
    .seat(1)
    .library('Plains', 'Plains')
    .at('precombatMain')
    .build();
  g.act(0).cast(BARGAIN, { pay: true });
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

/** The names of the cards in seat 0's hand. */
const handNames = (g: ScenarioGame): string[] =>
  (g.state.seats[0]?.hand ?? []).map((id) => {
    const obj = g.state.objects[id];
    const card = obj?.card == null ? undefined : g.state.cards[obj.card];
    return card === undefined ? '?' : (g.state.definitions[card.definition]?.name ?? '?');
  });

const TOP = ['Grizzly Bears', 'Serra Angel', 'Forest', 'Forest', 'Giant Spider'];

describe('CasualAgent and a look whose cards are paid for with life', () => {
  test('with plenty of life it keeps the cards worth the life, the expensive ones first, and not the extra lands', async () => {
    const g = board(30, TOP);
    g.expect.pending('chooseCards', 0);
    g.choose(0, await answer(g));
    expect(handNames(g).sort()).toEqual(['Giant Spider', 'Grizzly Bears', 'Serra Angel']);
    g.expect.life(0, 24);
  });

  test('at 13 life it pays only while the life stays above 10, so for one card, the best', async () => {
    const g = board(13, TOP);
    g.choose(0, await answer(g));
    expect(handNames(g)).toEqual(['Serra Angel']);
    g.expect.life(0, 11);
  });

  test('at 10 life it keeps nothing', async () => {
    const g = board(10, TOP);
    g.choose(0, await answer(g));
    expect(handNames(g)).toEqual([]);
    g.expect.life(0, 10);
  });
});
