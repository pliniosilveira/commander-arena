// CasualAgent answers "As this creature enters, choose two players" (`purpose` 'twoPlayers', Sower of Discord, CR 614.12a, 607.2d) with two opponents when there are two, the pair
// with the least life together, and with the only pair when it has one opponent; the answer is one the engine lists and accepts. The card is a SYNTHETIC probe built here.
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

/** The engine's synthetic Siege (an enchantment that chooses as it enters) with its text replaced by "choose two players" and the drain that reads them. */
function discord(): CardDefinition {
  const siege = syntheticCard('SYNTHETIC Siege of Choices');
  const face = siege.faces[0];
  if (face === undefined) throw new Error('no face');
  return {
    ...siege,
    name: 'SYNTHETIC Two Players Probe',
    faces: [
      {
        ...face,
        name: 'SYNTHETIC Two Players Probe',
        manaCost: ['1'],
        types: ['artifact'],
        colors: [],
        oracleText:
          'As this artifact enters, choose two players.\nWhenever damage is dealt to one of the chosen players, the other chosen player also loses that much life.',
        abilities: [
          { kind: 'replacement', replacement: { kind: 'asEntersChoose', what: 'twoPlayers' } },
          {
            kind: 'triggered',
            trigger: { kind: 'dealtDamageToPlayer', who: 'enteredChosenPlayers' },
            effect: {
              kind: 'loseLife',
              player: { kind: 'otherEnteredChosenPlayer' },
              amount: { kind: 'triggerDamage' },
            },
          },
        ],
      },
    ],
  } as CardDefinition;
}

const PROBE = discord();
const LIBRARY = Array.from({ length: 8 }, () => 'Forest');

/** Seats with the lives given; seat 0 casts the probe and is asked. */
function asked(lives: readonly number[]): ScenarioGame {
  const b = scenario({ seats: lives.length });
  lives.forEach((life, seat) => {
    b.seat(seat)
      .life(life)
      .library(...LIBRARY);
  });
  b.define(PROBE).seat(0).hand(PROBE.name).battlefield('Forest');
  const g = b.build();
  g.act(0).cast(PROBE.name, { pay: true });
  for (let i = 0; i < 20 && g.state.pending?.kind === 'priority'; i += 1) {
    g.act(g.state.pending.seat).pass();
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

describe('choose two players', () => {
  test.each([
    { lives: [40, 30, 20, 10], answer: 'seat:2,seat:3' },
    { lives: [40, 10, 20, 30], answer: 'seat:1,seat:2' },
    { lives: [5, 20, 20], answer: 'seat:1,seat:2' },
    { lives: [40, 20], answer: 'seat:0,seat:1' },
  ])('the casual agent with lives $lives answers $answer', async ({ lives, answer }) => {
    const g = asked(lives);
    g.expect.pending('chooseOption', 0);
    const a = await decide(g, new CasualAgent({ seed: 1 }));
    expect(a).toEqual({ kind: 'chooseOption', option: answer });
    expectLegal(g, a);
  });

  test('the random agent answers with a legal pair', async () => {
    const g = asked([40, 40, 40, 40]);
    for (let seed = 1; seed <= 5; seed++) {
      expectLegal(g, await decide(g, new RandomLegalAgent({ seed })));
    }
  });
});
