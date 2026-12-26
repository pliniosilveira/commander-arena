// CasualAgent answers "for each permanent, choose a counter on it; you may put another" (`addChosenCounters`, `counterPick` with `addsCounters`, CR 122.1, 608.2d): a helpful counter
// on its own permanent or a harmful one on an opponent's is put, never the other way round. The ability is a SYNTHETIC probe built here as the engine's AST.
import { type CardDefinition, syntheticCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { expect, test } from 'vitest';
import { CasualAgent } from '../src/index';
import { CTX } from './helpers';

function probe(): CardDefinition {
  const base = syntheticCard('SYNTHETIC Vanilla 5/5');
  const face = base.faces[0];
  if (face === undefined) throw new Error('no face');
  const name = 'SYNTHETIC Counter Probe';
  return {
    ...base,
    name,
    faces: [
      {
        ...face,
        name,
        manaCost: ['1'],
        types: ['sorcery'],
        subtypes: [],
        power: null,
        toughness: null,
        abilities: [],
        spell: {
          effect: {
            kind: 'addChosenCounters',
            objects: { kind: 'each', filter: { zone: 'battlefield' } },
          },
        },
      },
    ],
  } as CardDefinition;
}

test('the casual agent helps its own permanents and hurts the opponents', async () => {
  const card = probe();
  const g = scenario({ seats: 3 })
    .define(card)
    .seat(1)
    .battlefield('Wall of Stone', { counters: { stun: 1 } })
    .seat(2)
    .battlefield('Raging Goblin', { counters: { '+1/+1': 1 } })
    .seat(0)
    .hand(card.name)
    .battlefield('Grizzly Bears', { counters: { '+1/+1': 1 } })
    .battlefield('Forest')
    .at('precombatMain')
    .build();
  g.act(0).cast(card.name, { pay: true });
  g.passAll();
  const agent = new CasualAgent({ seed: 1 });
  for (let i = 0; i < 6 && g.state.pending?.kind === 'chooseOption'; i += 1) {
    const view = g.view(0);
    if (view.pending === null) throw new Error('the seat does not see its decision');
    g.act(0).choose(await agent.decide(view, view.pending, CTX));
  }
  expect(g.object('Grizzly Bears').counters['+1/+1']).toBe(2);
  expect(g.object('Wall of Stone').counters.stun).toBe(2);
  expect(g.object('Raging Goblin').counters['+1/+1']).toBe(1);
});
