// The villainous choice (CR 701.55a-b) asked of the CasualAgent and the HeuristicAgent, on real engine states. The cards are SYNTHETIC (packages/engine fixtures).
import { getView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent, HeuristicAgent } from '../src/index';
import { CTX } from './helpers';

const RITE = 'SYNTHETIC Villain Rite';
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains'];

const asked = (bears: number) => {
  const b = scenario();
  b.seat(0)
    .library(...FILLER)
    .hand(RITE)
    .battlefield('Swamp', 'Swamp', 'Swamp');
  b.seat(1).library(...FILLER);
  if (bears > 0) b.seat(1).battlefield('Grizzly Bears', { count: bears });
  const g = b.at('precombatMain').build();
  g.act(0).cast(RITE, { pay: true });
  g.passAll();
  return g;
};

describe.each([
  ['casual', () => new CasualAgent({ seed: 1 })],
  ['heuristic', () => new HeuristicAgent({ seed: 1 })],
])('%s', (_name, make) => {
  test.each([
    [0, /sacrifice/i],
    [2, /Dalek/i],
  ])('with %i creatures it takes the option that costs least', async (bears, expected) => {
    const g = asked(bears);
    const view = getView(g.state, 1);
    const pending = view.pending;
    expect(pending?.kind).toBe('chooseOption');
    if (pending === null || pending === undefined) return;
    const action = await make().decide(view, pending, CTX);
    expect(action.kind === 'chooseOption' && action.option).toMatch(expected);
    g.act(1).choose(action);
  });
});
