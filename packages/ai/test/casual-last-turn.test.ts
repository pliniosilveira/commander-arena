// An extra turn that ends in losing the game (Final Fortune, CR 500.7, 603.7): both agents cast it only when the extra turn wins.
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent, HeuristicAgent } from '../src/index';
import { answerFor } from './casual-helpers';
import { askHeuristic } from './heuristic-helpers';

/** SYNTHETIC: the shape of an extra turn with the loss at its end step. */
const GAMBLE: CardDefinition = {
  oracleId: null,
  name: 'SYNTHETIC Last Gamble',
  layout: 'normal',
  faces: [
    {
      name: 'SYNTHETIC Last Gamble',
      manaCost: ['R'],
      supertypes: [],
      types: ['instant'],
      subtypes: [],
      colors: ['R'],
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      oracleText:
        "Take an extra turn after this one. At the beginning of that turn's end step, you lose the game.",
      abilities: [],
      spell: {
        effect: {
          kind: 'extraTurn',
          player: { kind: 'you' },
          atEndStep: { kind: 'loseGame', player: { kind: 'you' } },
        },
      },
    },
  ],
  colorIdentity: ['R'],
  support: 'supported',
};

const game = (seats: 2 | 3, life: number) => {
  const b = scenario({ seats }).define(GAMBLE);
  b.seat(0).hand(GAMBLE.name).battlefield('Mountain').battlefield('Serra Angel');
  b.seat(1).life(life);
  return b.at('postcombatMain', { active: 0, turn: 4 }).build();
};

describe.each([
  ['CasualAgent', (g: ReturnType<typeof game>) => answerFor(g, new CasualAgent({ seed: 1 }))],
  [
    'HeuristicAgent',
    (g: ReturnType<typeof game>) => askHeuristic(g, new HeuristicAgent({ seed: 1 })),
  ],
] as const)('%s with a last-turn spell', (_name, ask) => {
  test('does not cast it when the extra turn does not win', async () => {
    expect(await ask(game(2, 20))).toEqual({ kind: 'pass' });
  });

  test('does not cast it with a second opponent left', async () => {
    expect(await ask(game(3, 4))).toEqual({ kind: 'pass' });
  });
});

describe('CasualAgent with a winning last turn', () => {
  test('casts it when the creatures it has are lethal in the extra turn', async () => {
    expect(await answerFor(game(2, 4), new CasualAgent({ seed: 1 }))).toMatchObject({
      kind: 'castSpell',
    });
  });
});
