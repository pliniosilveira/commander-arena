// A spell that keeps its caster from losing this turn (Angel's Grace, CR 101.2, 104.3): both agents cast it against lethal combat damage, and not before.
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent, HeuristicAgent } from '../src/index';
import { answerFor } from './casual-helpers';
import { askHeuristic } from './heuristic-helpers';

/** SYNTHETIC: the shape of a spell that keeps its caster in the game for a turn. */
const REPRIEVE: CardDefinition = {
  oracleId: null,
  name: 'SYNTHETIC Reprieve',
  layout: 'normal',
  faces: [
    {
      name: 'SYNTHETIC Reprieve',
      manaCost: ['W'],
      supertypes: [],
      types: ['instant'],
      subtypes: [],
      colors: ['W'],
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      oracleText:
        "You can't lose the game this turn and your opponents can't win the game this turn.",
      abilities: [],
      spell: {
        effect: {
          kind: 'playerCantLose',
          player: { kind: 'you' },
          what: ['game'],
          duration: 'untilEndOfTurn',
        },
      },
    },
  ],
  colorIdentity: ['W'],
  support: 'supported',
};

function attacked(life: number) {
  const b = scenario().define(REPRIEVE);
  b.seat(0).life(life).hand(REPRIEVE.name).battlefield('Plains');
  b.seat(1).battlefield('Serra Angel');
  const g = b.at('precombatMain', { active: 1, turn: 4 }).build();
  g.advanceTo('declareAttackers', { attack: false });
  g.act(1).declareAttackers([{ attacker: 'Serra Angel', target: { player: 0 } }]);
  g.act(1).pass();
  return g;
}

describe.each([
  ['CasualAgent', (g: ReturnType<typeof attacked>) => answerFor(g, new CasualAgent({ seed: 1 }))],
  [
    'HeuristicAgent',
    (g: ReturnType<typeof attacked>) => askHeuristic(g, new HeuristicAgent({ seed: 1 })),
  ],
] as const)('%s', (_name, ask) => {
  test('keeps it while the attack is not lethal', async () => {
    const g = attacked(20);
    g.advanceTo('declareBlockers', { block: false });
    g.act(1).pass();
    expect(await ask(g)).toEqual({ kind: 'pass' });
  });

  test('casts it when the attack is lethal', async () => {
    const g = attacked(4);
    g.advanceTo('declareBlockers', { block: false });
    g.act(1).pass();
    expect(await ask(g)).toMatchObject({ kind: 'castSpell' });
  });
});
