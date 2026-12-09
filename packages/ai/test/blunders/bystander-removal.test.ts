// Blunder suite (issue 624), removal in someone else's combat (issue 781): with three or more players the HeuristicAgent
// (seat 0) holds an instant removal spell while seat 1 attacks. The convention of the suite is in `removal.test.ts`.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { blunderAgent, playUntilPass } from './drive';

const V5 = 'SYNTHETIC Vanilla 5/5';
const LIBRARY = { count: 10 } as const;

/** Seat 1 attacks `defender` with a 5/5 and nobody blocks; seat 0 holds Murder with three Swamps. */
function attackOn(defender: 0 | 2) {
  const g = scenario({ seats: 3 })
    .seat(0)
    .hand('Murder')
    .battlefield('Swamp', { count: 3 })
    .library('Island', LIBRARY)
    .seat(1)
    .battlefield(V5)
    .library('Island', LIBRARY)
    .seat(2)
    .library('Island', LIBRARY)
    .at('precombatMain', { active: 1 })
    .build();
  g.playCombat({
    attack: [{ attacker: V5, target: { player: defender } }],
    until: 'declareBlockers',
  });
  while (g.deciding !== 0) g.pass(g.deciding);
  return g;
}

describe("removal in another player's combat", () => {
  test('a 5/5 attacking seat 2: the agent keeps Murder', async () => {
    // Wrong to cast here: the 5/5 hits another player, and the agent can still kill it later, when it threatens the agent.
    const g = attackOn(2);
    const { cast } = await playUntilPass(g, 0, blunderAgent(), 4);
    expect(cast).toEqual([]);
  });

  test('the same 5/5 attacking the agent: Murder kills it before damage', async () => {
    // The exception: the attack is on the agent, so the removal saves it 5 life now.
    const g = attackOn(0);
    const attacker = g.id(V5);
    const { cast, actions } = await playUntilPass(g, 0, blunderAgent(), 4);
    expect(cast).toEqual(['Murder']);
    expect(actions.find((a) => a.kind === 'chooseTargets')).toMatchObject({
      targets: [{ kind: 'object', id: attacker }],
    });
  });
});
