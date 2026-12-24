// "{B}, {T}, Exile X cards from your graveyard: Target creature gets -X/-X until end of turn." (Taigam, Sidisi's Hand): the CasualAgent exiles only as many cards as the best kill
// needs, and none when nothing dies. Cards are SYNTHETIC (engine fixtures).
import { type Action, checkInvariants } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent } from '../src/index';
import { CTX } from './helpers';

const SHRINKER = 'SYNTHETIC Grave Shrinker';
const PLAINS = Array.from({ length: 8 }, () => 'Plains');

function asked(theirs: readonly string[]): ScenarioGame {
  const g = scenario()
    .seat(0)
    .battlefield(SHRINKER, 'Swamp')
    .graveyard(...PLAINS.slice(0, 5))
    .library(...PLAINS)
    .seat(1)
    .battlefield(...theirs)
    .library(...PLAINS)
    .at('precombatMain', { active: 0 })
    .build();
  g.act(0).activate(SHRINKER);
  return g;
}

async function answer(g: ScenarioGame): Promise<Action> {
  const view = g.view(0);
  if (view.pending?.kind !== 'chooseX') throw new Error('X is not asked');
  return new CasualAgent({ seed: 1 }).decide(view, view.pending, CTX);
}

describe('CasualAgent and X graveyard cards as a cost', () => {
  test('two cards for a 2/2', async () => {
    const g = asked(['Grizzly Bears']);
    expect(await answer(g)).toEqual({ kind: 'chooseX', value: 2 });
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('no card when nothing would die', async () => {
    expect(await answer(asked([]))).toEqual({ kind: 'chooseX', value: 0 });
  });
});
