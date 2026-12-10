// CasualAgent, HeuristicAgent and RandomLegalAgent answer the question of CR 800.4g (an opponent who had to separate piles has left the game: which other opponent makes the
// choice instead), and the opponent chosen answers the choice it makes on behalf of the player who left, with actions the engine lists and accepts. A real four-seat engine state
// built with the scenario DSL and the SYNTHETIC card of the engine's fixtures.
import {
  type Action,
  applyAction,
  type GameState,
  getLegalActions,
  getView,
} from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent, HeuristicAgent, RandomLegalAgent } from '../src/index';
import { CTX } from './helpers';

const READING = 'SYNTHETIC Pile Reading';
const TOP = ['Grizzly Bears', 'Giant Spider', 'Serra Angel', 'Lightning Bolt', 'Sol Ring'];
const REST = Array.from({ length: 8 }, () => 'Plains');

/** Seat 0 resolved the card and chose seat 1 to separate; seat 1 has conceded, so seat 0 is asked who separates instead. */
function asked(): ScenarioGame {
  const b = scenario({ seats: 4 }).seat(0).hand(READING).pool('UUUUUU');
  for (const name of [...TOP, ...REST]) b.library(name);
  for (let seat = 1; seat < 4; seat += 1) b.seat(seat).library(...REST);
  const g = b.at('precombatMain', { active: 0, turn: 1 }).build();
  g.act(0).cast(READING, { pay: true });
  g.passAll();
  g.act(0).chooseOption('seat:1');
  g.act(1).concede();
  return g;
}

type Agent = CasualAgent | HeuristicAgent | RandomLegalAgent;

async function decide(g: ScenarioGame, seat: number, agent: Agent): Promise<Action> {
  const view = g.view(seat);
  if (view.pending === null) throw new Error('the seat does not see its decision');
  return agent.decide(view, view.pending, CTX);
}

const isLegal = (state: GameState, seat: number, a: Action) =>
  getLegalActions(state, seat).some((l) => JSON.stringify(l) === JSON.stringify(a));

describe('the player who makes the choice of a player who left (CR 800.4g)', () => {
  test.each([
    ['casual', () => new CasualAgent({ seed: 1 })],
    ['heuristic', () => new HeuristicAgent({ seed: 1 })],
    ['random', () => new RandomLegalAgent({ seed: 1 })],
  ])(
    'the %s agent answers the controller’s question, then the choice as the stand-in',
    async (_name, make) => {
      const g = asked();
      g.expect.pending('chooseOption', 0);
      const pick = await decide(g, 0, make());
      if (pick.kind !== 'chooseOption') throw new Error(`expected chooseOption, got ${pick.kind}`);
      expect(['seat:2', 'seat:3']).toContain(pick.option);
      expect(isLegal(g.state, 0, pick)).toBe(true);
      const chosen = applyAction(g.state, 0, pick);
      if (!chosen.ok) throw new Error(chosen.error);

      const standIn = Number(pick.option.slice('seat:'.length));
      const after = chosen.state;
      expect(after.pending?.seat).toBe(standIn);
      expect(after.pending?.onBehalfOf).toBe(1);
      const view = getView(after, standIn);
      if (view.pending === null) throw new Error('the stand-in does not see its decision');
      const split = await make().decide(view, view.pending, CTX);
      // Any set of the cards is a separation, more than the legal-action listing spells out: the engine accepting it is the check.
      expect(split.kind).toBe('chooseCards');
      expect(applyAction(after, standIn, split).ok).toBe(true);
    },
  );

  test('the casual agent takes the first opponent offered', async () => {
    const a = await decide(asked(), 0, new CasualAgent({ seed: 1 }));
    expect(a).toEqual({ kind: 'chooseOption', option: 'seat:2' });
  });
});
