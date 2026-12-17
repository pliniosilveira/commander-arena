// CasualAgent answers "As this creature enters, choose left or right" (`purpose` 'direction', Pramikon, Sky Rampart, CR 614.12a, 101.4, 803.1a, 803.1b) with the direction whose
// nearest opponent still in the game has the least life, ties to left; the answer is one the engine lists and accepts. The card is a SYNTHETIC probe built here.
import {
  type Action,
  applyAction,
  type CardDefinition,
  getLegalActions,
  syntheticCard,
} from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent, RandomLegalAgent } from '../src/index';
import { CTX } from './helpers';

/** The engine's synthetic Siege (an enchantment that chooses as it enters) with its text replaced by "choose left or right". */
function compass(): CardDefinition {
  const siege = syntheticCard('SYNTHETIC Siege of Choices');
  const face = siege.faces[0];
  if (face === undefined) throw new Error('no face');
  return {
    ...siege,
    name: 'SYNTHETIC Direction Probe',
    faces: [
      {
        ...face,
        name: 'SYNTHETIC Direction Probe',
        manaCost: ['1'],
        types: ['artifact'],
        colors: [],
        oracleText:
          'As this artifact enters, choose left or right.\nEach player may attack only the nearest opponent in the chosen direction and planeswalkers controlled by that opponent.',
        abilities: [
          { kind: 'replacement', replacement: { kind: 'asEntersChoose', what: 'direction' } },
          { kind: 'static', static: { kind: 'attackOnlyNearestChosen' } },
        ],
      },
    ],
  } as CardDefinition;
}

const PROBE = compass();
const LIBRARY = Array.from({ length: 8 }, () => 'Forest');

/** Four seats with the lives given; seat 0 casts the probe and is asked. `concede` seats leave first. */
function asked(lives: readonly number[], concede: readonly number[] = []): ScenarioGame {
  const b = scenario({ seats: lives.length });
  lives.forEach((life, seat) => {
    b.seat(seat)
      .life(life)
      .library(...LIBRARY);
  });
  b.define(PROBE).seat(0).hand(PROBE.name).battlefield('Forest');
  const g = b.build();
  g.act(0).cast(PROBE.name, { pay: true });
  // The players who leave do so while the spell waits on the stack (CR 800.4a); the others pass until it resolves and asks.
  for (let i = 0; i < 20 && g.state.pending?.kind === 'priority'; i += 1) {
    const seat = g.state.pending.seat;
    if (concede.includes(seat)) g.act(seat).concede();
    else g.act(seat).pass();
  }
  return g;
}

async function decide(g: ScenarioGame, agent: CasualAgent | RandomLegalAgent): Promise<Action> {
  const view = g.view(0);
  if (view.pending === null) throw new Error('the seat does not see its decision');
  return agent.decide(view, view.pending, CTX);
}

function expectLegal(g: ScenarioGame, action: Action) {
  expect(
    getLegalActions(g.state, 0).some((a) => JSON.stringify(a) === JSON.stringify(action)),
  ).toBe(true);
  expect(applyAction(g.state, 0, action).ok).toBe(true);
}

describe('choose left or right', () => {
  test.each([
    { lives: [40, 10, 40, 30], answer: 'left' },
    { lives: [40, 30, 40, 10], answer: 'right' },
    { lives: [40, 20, 40, 20], answer: 'left' },
    { lives: [40, 25, 12], answer: 'right' },
  ])('the casual agent with lives $lives answers $answer', async ({ lives, answer }) => {
    const g = asked(lives);
    g.expect.pending('chooseOption', 0);
    const a = await decide(g, new CasualAgent({ seed: 1 }));
    expect(a).toEqual({ kind: 'chooseOption', option: answer });
    expectLegal(g, a);
  });

  test('a seat that left the game is skipped: the next one to the left is read', async () => {
    const g = asked([40, 5, 30, 20], [1]);
    const a = await decide(g, new CasualAgent({ seed: 1 }));
    expect(a).toEqual({ kind: 'chooseOption', option: 'right' });
    expectLegal(g, a);
  });

  test('the random agent answers with a legal direction', async () => {
    const g = asked([40, 40, 40, 40]);
    for (let seed = 1; seed <= 5; seed++) {
      expectLegal(g, await decide(g, new RandomLegalAgent({ seed })));
    }
  });
});
