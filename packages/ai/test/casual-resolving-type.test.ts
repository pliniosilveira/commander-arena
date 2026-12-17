// CasualAgent answers "Choose a permanent type" as a spell resolves (CR 110.4, 608.2d): the permanent type its own graveyard holds the most cards of, `creature` with none to count. Every answer
// is one the engine lists and accepts. The spell is SYNTHETIC (the shape of the engine's fixture builder, which is not part of the public API); the other cards are real fixtures.
import {
  applyAction,
  type CardDefinition,
  type ChooseOptionDecision,
} from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent } from '../src/index';
import { CTX } from './helpers';

const SPELL: CardDefinition = {
  oracleId: null,
  name: 'SYNTHETIC AI Renaissance',
  layout: 'normal',
  faces: [
    {
      name: 'SYNTHETIC AI Renaissance',
      manaCost: ['G'],
      supertypes: [],
      types: ['sorcery'],
      subtypes: [],
      colors: ['G'],
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      oracleText:
        'Choose a permanent type. Return all cards of the chosen type from your graveyard to your hand.',
      abilities: [],
      spell: {
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'chooseCreatureType', permanentType: true },
            {
              kind: 'moveToZone',
              objects: {
                kind: 'each',
                filter: { zone: 'graveyard', controller: 'you', chosenCardType: true },
              },
              to: 'hand',
            },
          ],
        },
      },
    },
  ],
  colorIdentity: ['G'],
  support: 'supported',
};

function atQuestion(yard: readonly string[]): ScenarioGame {
  let b = scenario().define(SPELL).seat(0).hand(SPELL.name).battlefield('Forest');
  for (const name of yard) b = b.graveyard(name);
  const g = b.seat(1).build();
  g.act(0).cast(SPELL.name, { pay: true });
  g.passAll();
  g.expect.pending('chooseOption', 0);
  return g;
}

async function answer(g: ScenarioGame): Promise<string> {
  const view = g.view(0);
  if (view.pending === null) throw new Error('the seat does not see its decision');
  const action = await new CasualAgent({ seed: 1 }).decide(view, view.pending, CTX);
  if (action.kind !== 'chooseOption') throw new Error(`expected chooseOption, got ${action.kind}`);
  const d = g.state.pending as ChooseOptionDecision;
  expect(d.purpose).toBe('resolvingCardType');
  expect(d.options).toContain(action.option);
  expect(applyAction(g.state, 0, action).ok).toBe(true);
  return action.option;
}

describe('the permanent type CasualAgent chooses', () => {
  test('the type its graveyard holds the most of', async () => {
    expect(await answer(atQuestion(['Grizzly Bears', 'Llanowar Elves', 'Sol Ring']))).toBe(
      'creature',
    );
    expect(await answer(atQuestion(['Sol Ring', 'Sol Ring', 'Grizzly Bears']))).toBe('artifact');
    expect(await answer(atQuestion(['Island', 'Forest', 'Grizzly Bears']))).toBe('land');
  });

  test('a card of another kind is not counted: instants are not permanent types', async () => {
    expect(await answer(atQuestion(['Lightning Bolt', 'Lightning Bolt', 'Sol Ring']))).toBe(
      'artifact',
    );
  });

  test('creature with nothing to count', async () => {
    expect(await answer(atQuestion([]))).toBe('creature');
  });
});
