// CasualAgent and an ability of a card in the command zone that puts it onto the battlefield (Derevi, issue 218, CR 113.6b). The commander is SYNTHETIC.
import type { Action } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent } from '../src/index';
import { CTX } from './helpers';

const NAME = 'SYNTHETIC Returning Commander';
const CARD = {
  name: NAME,
  oracleId: null,
  layout: 'normal' as const,
  support: 'supported' as const,
  colorIdentity: ['U' as const],
  faces: [
    {
      name: NAME,
      manaCost: ['6', 'U'],
      types: ['creature' as const],
      supertypes: ['legendary' as const],
      subtypes: [],
      colors: ['U' as const],
      power: 3,
      toughness: 3,
      loyalty: null,
      defense: null,
      spell: null,
      oracleText: 'SYNTHETIC',
      abilities: [
        {
          kind: 'activated' as const,
          cost: [{ kind: 'mana' as const, symbols: ['1' as const, 'U' as const] }],
          functionsIn: 'command' as const,
          effect: {
            kind: 'moveToZone' as const,
            objects: { kind: 'this' as const },
            to: 'battlefield' as const,
            controller: 'you' as const,
          },
        },
      ],
    },
  ],
};

async function answer(g: ScenarioGame): Promise<Action> {
  const decision = g.state.pending;
  if (decision === null) throw new Error('nothing is pending');
  const view = g.view(decision.seat);
  if (view.pending === null) throw new Error('the seat does not see its decision');
  return new CasualAgent({ seed: 1 }).decide(view, view.pending, CTX);
}

describe('a commander that puts itself onto the battlefield', () => {
  test('on spare mana after combat the agent activates it', async () => {
    const g = scenario()
      .define(CARD)
      .seat(0)
      .commander(NAME)
      .battlefield('Island', { count: 2 })
      .library('Island')
      .seat(1)
      .library('Island')
      .at('postcombatMain', { active: 0 })
      .build();
    expect(await answer(g)).toMatchObject({
      kind: 'activate',
      object: g.id({ name: NAME, zone: 'command' }),
    });
  });
});
