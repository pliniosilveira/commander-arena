// "{R}, Unattach this Equipment: ..." (CR 701.3d, 118.3, 602.2b) seen from the CasualAgent and the HeuristicAgent, on real engine states (SYNTHETIC Equipment of the engine's fixtures).
// The cost is paid by the engine as the ability is activated, so the agents only see the option while the Equipment is attached, and the mana decision that follows the activation is
// answered like that of any other ability.
import { type Action, applyAction, getLegalActions } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { HeuristicAgent } from '../src/index';
import { answer } from './casual-helpers';
import { CTX } from './helpers';

const BLADE = 'SYNTHETIC Unattach Blade';

const UNATTACH = 1; // static, the ability with the cost, equip

const activations = (g: ScenarioGame): Action[] =>
  getLegalActions(g.state, 0).filter(
    (a) => a.kind === 'activate' && a.object === g.id(BLADE) && a.abilityIndex === UNATTACH,
  );

const game = (attached: boolean, seats: 2 | 3 = 3): ScenarioGame => {
  const b = scenario({ seats })
    .seat(0)
    .battlefield('Grizzly Bears')
    .battlefield(BLADE, attached ? { attachedTo: 'Grizzly Bears' } : {})
    .battlefield('Mountain');
  for (let s = 1; s < seats; s++) b.seat(s as 1 | 2).battlefield('Giant Spider');
  return b.build();
};

describe('the agents and "Unattach this Equipment" as a cost', () => {
  test('the engine lists the activation only while the Equipment is attached', () => {
    expect(activations(game(false))).toHaveLength(0);
    expect(activations(game(true)).length).toBeGreaterThan(0);
  });

  test('the mana decision of the activation is answered with a legal payment, and the Equipment comes loose', async () => {
    const g = game(true);
    g.act(0).activate(BLADE, { ability: UNATTACH });
    // The cost is paid as the ability is activated: the Equipment is loose while the mana decision is open.
    g.expect.attached(BLADE, null);
    const pending = g.state.pending;
    if (pending?.kind !== 'payMana') throw new Error('expected the mana decision');
    const action = await answer(g);
    expect(applyAction(g.state, pending.seat, action).ok).toBe(true);
  });

  test('the HeuristicAgent answers the priority decision with an action the engine lists, attached or not', async () => {
    for (const attached of [true, false]) {
      const g = game(attached);
      const view = g.view(0);
      const decision = view.pending;
      if (decision?.kind !== 'priority') throw new Error('expected a priority decision');
      const action = await new HeuristicAgent({ seed: 3 }).decide(view, decision, CTX);
      expect(applyAction(g.state, 0, action).ok).toBe(true);
    }
  });
});
