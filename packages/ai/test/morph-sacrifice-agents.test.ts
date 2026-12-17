// The agents and a morph cost that sacrifices a creature (CR 702.37e, 118.3; Gift of Doom): the view of the controller says the turn-up sacrifices (`turnFaceUpSacrifice`), the agents
// never take the special action (what it gives up is worth more), and they answer the two choices of it legally when an effect or a test starts it. Cards are SYNTHETIC (the engine's
// synthetic-morph-sacrifice.ts).
import { getView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { chooseTurnFaceUp } from '../src/casual-face-down';
import { CasualAgent, GreedyAgent, HeuristicAgent, RandomLegalAgent } from '../src/index';
import { answer, expectLegal } from './casual-helpers';

const GIFT = 'SYNTHETIC Morph Gift';
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

const build = () =>
  scenario()
    .seat(0)
    .life(20)
    .library(...FILLER)
    .battlefield(GIFT, { faceDown: 'morph' })
    .battlefield('Grizzly Bears')
    .battlefield('Llanowar Elves')
    .seat(1)
    .life(20)
    .library(...FILLER)
    .battlefield('Serra Angel')
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

describe('the agents and "Morph—Sacrifice another creature."', () => {
  test('the view of the controller says the turn-up sacrifices, and the casual agent does not offer to take it', () => {
    const g = build();
    const view = getView(g.state, 0);
    const down = view.battlefield.find((o) => o.faceDown === true);
    expect(down?.turnFaceUpSacrifice).toBe(true);
    expect(down?.ifFaceUp?.power).toBeNull();
    expect(view.pending?.kind).toBe('priority');
    if (view.pending?.kind !== 'priority') return;
    expect(view.pending.options.some((o) => o.kind === 'turnFaceUp')).toBe(true);
    expect(chooseTurnFaceUp(view, view.pending)).toBeNull();
  });

  test('every agent answers the choice of the creature to sacrifice, and of what to attach to, legally', async () => {
    for (const agent of [
      new CasualAgent({ seed: 1 }),
      new GreedyAgent({ seed: 3 }),
      new RandomLegalAgent({ seed: 4 }),
      new HeuristicAgent({ seed: 5 }),
    ]) {
      const g = build();
      g.act(0).turnFaceUp(GIFT);
      expect(g.state.pending).toMatchObject({ kind: 'choosePermanent', purpose: 'sacrifice' });
      const sacrifice = await answer(g, agent);
      expectLegal(g, sacrifice);
      g.choose(0, sacrifice);
      expect(g.state.pending).toMatchObject({ kind: 'choosePermanent', purpose: 'auraHost' });
      const attach = await answer(g, agent);
      expectLegal(g, attach);
      g.choose(0, attach);
      expect(g.state.pending?.kind).toBe('priority');
    }
  });
});
