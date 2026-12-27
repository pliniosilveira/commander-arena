// CasualAgent answers "As this land enters, choose a basic land type" (CR 305.6, 614.12a) with the type whose mana its hand asks for; the random agent only offers the five.
import {
  applyAction,
  type CardDefinition,
  type ChooseOptionDecision,
  validateCard,
} from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent, RandomLegalAgent } from '../src/index';
import { CTX } from './helpers';

function land(name: string): CardDefinition {
  return {
    oracleId: null,
    name,
    layout: 'normal',
    colorIdentity: [],
    support: 'supported',
    faces: [
      {
        name,
        manaCost: null,
        supertypes: [],
        types: ['land'],
        subtypes: [],
        oracleText: '',
        colors: [],
        power: null,
        toughness: null,
        loyalty: null,
        defense: null,
        spell: null,
        abilities: [
          { kind: 'replacement', replacement: { kind: 'asEntersChoose', what: 'basicLandType' } },
          {
            kind: 'static',
            static: {
              kind: 'setTypes',
              subject: { kind: 'this' },
              chosenType: true,
              additive: true,
              ofLandType: true,
            },
          },
        ],
      },
    ],
  };
}

const GATE = land('SYNTHETIC Gate');
const BLUE: CardDefinition = {
  oracleId: null,
  name: 'SYNTHETIC Blue Spell',
  layout: 'normal',
  colorIdentity: ['U'],
  support: 'supported',
  faces: [
    {
      name: 'SYNTHETIC Blue Spell',
      manaCost: ['1', 'U', 'U'],
      supertypes: [],
      types: ['sorcery'],
      subtypes: [],
      oracleText: '',
      colors: ['U'],
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      spell: { effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 } },
      abilities: [],
    },
  ],
};

function atQuestion(): ScenarioGame {
  const g = scenario().define(GATE).define(BLUE).seat(0).hand(GATE.name, BLUE.name).seat(1).build();
  g.act(0).playLand(GATE.name);
  g.expect.pending('chooseOption', 0);
  return g;
}

describe('the basic land type', () => {
  test('the definition is valid', () => {
    expect(validateCard(GATE)).toEqual([]);
  });

  test.each([
    ['CasualAgent', new CasualAgent({ seed: 1 }), 'Island'],
    ['RandomLegalAgent', new RandomLegalAgent({ seed: 3 }), null],
  ])('%s gives a legal answer', async (_, agent, expected) => {
    const g = atQuestion();
    const view = g.view(0);
    if (view.pending === null) throw new Error('the seat does not see its decision');
    const action = await agent.decide(view, view.pending, CTX);
    if (action.kind !== 'chooseOption')
      throw new Error(`expected chooseOption, got ${action.kind}`);
    const d = g.state.pending as ChooseOptionDecision;
    expect(d.options).toEqual(['Plains', 'Island', 'Swamp', 'Mountain', 'Forest']);
    expect(d.options).toContain(action.option);
    if (expected !== null) expect(action.option).toBe(expected);
    expect(applyAction(g.state, 0, action).ok).toBe(true);
  });
});
