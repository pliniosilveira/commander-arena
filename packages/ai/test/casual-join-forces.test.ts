// Join forces: the CasualAgent pays all it can into its own spell and nothing into another player's (every player gets the same from it). The cards are SYNTHETIC.
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent } from '../src/index';
import { CTX } from './helpers';

const STUDY = 'SYNTHETIC Shared Study';

function asked(): ScenarioGame {
  const g = scenario({ seats: 3 })
    .seat(0)
    .hand(STUDY)
    .battlefield('Island', 'Island', 'Island')
    .library('Island', 'Island', 'Island', 'Island')
    .seat(1)
    .battlefield('Island', 'Island')
    .library('Island', 'Island', 'Island', 'Island')
    .seat(2)
    .library('Island', 'Island', 'Island', 'Island')
    .build();
  g.act(0).cast(STUDY, { pay: true });
  g.passAll();
  return g;
}

async function decide(g: ScenarioGame, seat: 0 | 1) {
  const view = g.view(seat);
  if (view.pending === null) throw new Error('the seat does not see its decision');
  return new CasualAgent({ seed: 1 }).decide(view, view.pending, CTX);
}

describe('join forces', () => {
  test('the caster pays all it can, another player nothing', async () => {
    const g = asked();
    expect(await decide(g, 0)).toEqual({ kind: 'chooseX', value: 2 });
    g.act(0).chooseX(0);
    expect(await decide(g, 1)).toEqual({ kind: 'chooseX', value: 0 });
  });
});
