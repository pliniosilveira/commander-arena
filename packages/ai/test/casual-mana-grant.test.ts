// "You may pay {W}{U}{B}{R}{G} rather than pay the mana cost for spells you cast." (`grantManaAlternative`, CR 118.9): the engine lists a `castSpell { alternative: 'manaGrant' }`
// option beside the ordinary cast. The agents take it only for a card the mana cost cannot pay. SYNTHETIC cards, defined here.
import type { Action } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent, GreedyAgent, HeuristicAgent } from '../src/index';
import { CTX } from './helpers';

const PATRON = {
  oracleId: null,
  name: 'SYNTHETIC Color Patron',
  layout: 'normal',
  colorIdentity: [],
  support: 'supported',
  faces: [
    {
      name: 'SYNTHETIC Color Patron',
      manaCost: ['3'],
      supertypes: [],
      types: ['artifact'],
      subtypes: [],
      colors: [],
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      oracleText: 'You may pay {W}{U}{B}{R}{G} rather than pay the mana cost for spells you cast.',
      abilities: [
        {
          kind: 'static',
          static: {
            kind: 'grantManaAlternative',
            what: { controller: 'you' },
            symbols: ['W', 'U', 'B', 'R', 'G'],
          },
        },
      ],
      spell: null,
    },
  ],
} as const;

const HUGE = {
  ...PATRON,
  name: 'SYNTHETIC Huge Beast',
  faces: [
    {
      ...PATRON.faces[0],
      name: 'SYNTHETIC Huge Beast',
      manaCost: ['9', 'G', 'G'],
      types: ['creature'],
      colors: ['G'],
      power: 9,
      toughness: 9,
      oracleText: '',
      abilities: [],
    },
  ],
  colorIdentity: ['G'],
} as const;

function armed(spell: string): ScenarioGame {
  return scenario()
    .define(PATRON as never)
    .define(HUGE as never)
    .seat(0)
    .battlefield(PATRON.name, 'Plains', 'Island', 'Swamp', 'Mountain', 'Forest')
    .hand(spell)
    .seat(1)
    .library('Island', 'Island', 'Island')
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
}

async function answer(g: ScenarioGame, agent: CasualAgent): Promise<Action> {
  const decision = g.state.pending;
  if (decision === null) throw new Error('nothing is pending');
  const view = g.view(decision.seat);
  if (view.pending === null) throw new Error('the seat does not see its decision');
  return agent.decide(view, view.pending, CTX);
}

const agents = {
  casual: () => new CasualAgent({ seed: 1 }),
  greedy: () => new GreedyAgent({ seed: 1 }),
  heuristic: () => new HeuristicAgent({ seed: 1 }),
};

describe.each(Object.entries(agents))('%s agent', (_name, make) => {
  test('a creature too expensive for its mana cost is cast for the granted mana', async () => {
    const g = armed(HUGE.name);
    const action = await answer(g, make() as CasualAgent);
    expect(action).toMatchObject({ kind: 'castSpell', alternative: 'manaGrant' });
  });

  test('a creature it can pay for is cast the ordinary way', async () => {
    const g = armed('Grizzly Bears');
    const action = await answer(g, make() as CasualAgent);
    expect(action).toEqual({ kind: 'castSpell', object: g.id('Grizzly Bears') });
  });
});
