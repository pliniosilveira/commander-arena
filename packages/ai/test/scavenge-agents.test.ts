// The agents and Scavenge (CR 702.97a; SYNTHETIC cards of the engine fixtures `synthetic-scavenge.ts`): Scavenge is an `activate` option from the graveyard, every answer an agent
// gives is one the engine lists, and the casual agent scavenges a card of its own in its main phase when it has a creature to put the counters on.
import { getLegalActions } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent, HeuristicAgent, RandomLegalAgent } from '../src/index';
import { answerFor, expectLegal } from './casual-helpers';
import { askHeuristic } from './heuristic-helpers';

const LIBRARY = Array.from({ length: 10 }, () => 'Forest');
const BRUTE = 'SYNTHETIC Scavenge Brute'; // 3/2, Scavenge {1}{G}

const agents: readonly [string, () => { decide: CasualAgent['decide'] }][] = [
  ['random', () => new RandomLegalAgent({ seed: 3 })],
  ['casual', () => new CasualAgent({ seed: 3 })],
];

/** The card is in the graveyard with two Forests to pay for Scavenge and a Bear to take the counters, at the step given. */
function atMain(step: 'precombatMain' | 'beginningOfCombat' = 'precombatMain', bear = true) {
  return scenario()
    .seat(0)
    .graveyard(BRUTE)
    .battlefield('Forest', 'Forest', ...(bear ? ['Grizzly Bears'] : []))
    .library(...LIBRARY)
    .seat(1)
    .library(...LIBRARY)
    .at(step)
    .build();
}

describe('Scavenge: an option from the graveyard', () => {
  test.each(agents)('the %s agent answers with an action the engine lists', async (_n, make) => {
    const g: ScenarioGame = atMain();
    expectLegal(g, await answerFor(g, make() as CasualAgent));
  });

  test('the heuristic agent answers with an action the engine lists', async () => {
    const g = atMain();
    expectLegal(g, await askHeuristic(g, new HeuristicAgent({ seed: 1 })));
  });

  test('the casual agent scavenges a card of its own in its main phase', async () => {
    const g = atMain();
    expect(await answerFor(g, new CasualAgent({ seed: 3 }))).toMatchObject({
      kind: 'activate',
      object: g.id({ name: BRUTE, zone: 'graveyard' }),
    });
  });

  test('not in combat (the engine lists it only at sorcery speed)', () => {
    const kinds = getLegalActions(atMain('beginningOfCombat').state, 0).map((a) => a.kind);
    expect(kinds).not.toContain('activate');
  });

  test('the casual agent does not scavenge with no creature of its own on the battlefield', async () => {
    const g = atMain('precombatMain', false);
    const answer = await answerFor(g, new CasualAgent({ seed: 3 }));
    expect(answer).not.toMatchObject({ kind: 'activate' });
  });
});
