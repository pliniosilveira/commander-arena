// CasualAgent answers "As this artifact enters, choose two colors" (`purpose` 'twoColors', Seal of the Guildpact, CR 105.2, 614.12a) with the two colors its own cards have most of, and the
// engine accepts the answer. The card is a SYNTHETIC probe built here.
import { applyAction, type CardDefinition, syntheticCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent } from '../src/index';
import { CTX } from './helpers';

function seal(): CardDefinition {
  const base = syntheticCard('SYNTHETIC Siege of Choices');
  const face = base.faces[0];
  if (face === undefined) throw new Error('no face');
  return {
    ...base,
    name: 'SYNTHETIC Two Colors Probe',
    faces: [
      {
        ...face,
        name: 'SYNTHETIC Two Colors Probe',
        manaCost: ['1'],
        types: ['artifact'],
        colors: [],
        oracleText: 'As this artifact enters, choose two colors.',
        abilities: [
          { kind: 'replacement', replacement: { kind: 'asEntersChoose', what: 'twoColors' } },
        ],
      },
    ],
  } as CardDefinition;
}

const PROBE = seal();

describe('choose two colors', () => {
  test('picks the colors of its own cards', async () => {
    const b = scenario({ seats: 3 }).define(PROBE);
    for (const seat of [1, 2] as const) b.seat(seat).library('Forest', 'Forest');
    b.seat(0)
      .library('Forest', 'Forest')
      .hand(PROBE.name, 'Grizzly Bears', 'Llanowar Elves')
      .battlefield('Forest');
    const g = b.build();
    g.act(0).cast(PROBE.name, { pay: true });
    g.passAll();
    const view = g.view(0);
    if (view.pending?.kind !== 'chooseOption') throw new Error('no question');
    const action = await new CasualAgent({ seed: 1 }).decide(view, view.pending, CTX);
    // Green cards only: every pair with green ties, and the first of them in the list is white and green.
    expect(action).toEqual({ kind: 'chooseOption', option: 'W+G' });
    expect(applyAction(g.state, 0, action).ok).toBe(true);
  });
});
