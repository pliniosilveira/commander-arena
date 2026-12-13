// The AI's answer to "return any number of other creature cards with total power X or less from your graveyard" (a `chooseCards` decision of purpose `move` with `maxTotalPower`,
// Moorland Rescuer, CR 208.1, 608.2d). The cards are SYNTHETIC; the decision is built by hand.
import type { ChooseCardsDecision, ObjectId } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent, HeuristicAgent, RandomLegalAgent } from '../src/index';
import { CTX } from './helpers';

function decision(values: Record<ObjectId, number>, limit: number): ChooseCardsDecision {
  const legal = Object.keys(values) as ObjectId[];
  return {
    id: 'd1',
    seat: 0,
    kind: 'chooseCards',
    source: 'o99',
    purpose: 'move',
    zone: 'graveyard',
    legal,
    min: 0,
    max: legal.length,
    reveal: true,
    prompt: 'Choose',
    maxTotalPower: { limit, values },
  };
}

describe('"any number of creature cards with total power X or less"', () => {
  test('the casual agent takes the set with the greatest total power that fits', async () => {
    const g = scenario().seat(0).seat(1).at('precombatMain', { active: 0 }).build();
    const d = decision({ o1: 3, o2: 2, o3: 2, o4: 5 }, 4);
    const action = await new CasualAgent({ seed: 1 }).decide(g.view(0), d, CTX);
    expect(action).toEqual({ kind: 'chooseCards', objects: ['o2', 'o3'] });
  });

  test('a creature with 0 power is always taken, and a card above the limit never', async () => {
    const g = scenario().seat(0).seat(1).at('precombatMain', { active: 0 }).build();
    const d = decision({ o1: 0, o2: 7, o3: 1 }, 3);
    const action = await new CasualAgent({ seed: 1 }).decide(g.view(0), d, CTX);
    expect(action).toEqual({ kind: 'chooseCards', objects: ['o1', 'o3'] });
  });

  test('the other agents answer within the total', async () => {
    const g = scenario().seat(0).seat(1).at('precombatMain', { active: 0 }).build();
    const d = decision({ o1: 3, o2: 2, o3: 2, o4: 5 }, 4);
    for (const agent of [new HeuristicAgent({ seed: 1 }), new RandomLegalAgent({ seed: 1 })]) {
      const action = await agent.decide(g.view(0), d, CTX);
      if (action.kind !== 'chooseCards') throw new Error('not a card choice');
      const total = action.objects.reduce((n, id) => n + (d.maxTotalPower?.values[id] ?? 0), 0);
      expect(total).toBeLessThanOrEqual(4);
    }
  });
});
