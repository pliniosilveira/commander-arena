// The AI's answers to "search your library for a red or white instant card with mana value 4 or less and cast that card without paying its mana cost" (CR 701.23, 608.2g,
// 118.9): the question of the search says its card is cast (`castFound`), CasualAgent finds the one worth the most, answers the question of the cast and the target, and the
// engine accepts each answer; RandomLegalAgent's answers are all accepted. The cards are SYNTHETIC (see the engine's synthetic-search-cast.ts) or real fixtures.
import { applyAction, type ChooseCardsDecision, getView } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent, RandomLegalAgent } from '../src/index';
import { CTX } from './helpers';

const TUTOR = 'SYNTHETIC Free Tutor';

function decisionOf(g: ScenarioGame): ChooseCardsDecision {
  const d = g.state.pending;
  if (d?.kind !== 'chooseCards') throw new Error(`expected chooseCards, got ${d?.kind}`);
  return d;
}

function tutor() {
  const g = scenario()
    .seat(0)
    .hand(TUTOR)
    .battlefield('Mountain', 'Plains')
    .library('SYNTHETIC White Ward', { label: 'ward' })
    .library('Lightning Bolt', { label: 'bolt' })
    .library('Plains', 'Plains', 'Plains')
    .seat(1)
    .life(20)
    .library('Plains', 'Plains', 'Plains')
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
  g.act(0).cast(TUTOR, { pay: true });
  g.passAll();
  return g;
}

describe('the search that casts its card', () => {
  test('the question says the card found is cast', () => {
    const g = tutor();
    const d = decisionOf(g);
    expect(d.purpose).toBe('search');
    expect(d.castFound).toBe(true);
  });

  test('RandomLegalAgent: 40 seeds, every answer to the search and the cast is accepted by the engine', async () => {
    for (let seed = 1; seed <= 40; seed += 1) {
      let state = tutor().state;
      const agent = new RandomLegalAgent({ seed });
      for (
        let step = 0;
        step < 6 && state.pending !== null && state.pending.kind !== 'priority';
        step += 1
      ) {
        const pending = state.pending;
        const seat = pending.seat;
        const action = await agent.decide(getView(state, seat), pending, CTX);
        const result = applyAction(state, seat, action);
        expect(result.ok, `seed ${seed} step ${step}`).toBe(true);
        if (!result.ok) break;
        state = result.state;
      }
      expect(agent.fallbacks, `seed ${seed}`).toHaveLength(0);
    }
  });

  test('CasualAgent finds the card worth the most (the highest mana value) and casts it', async () => {
    const g = tutor();
    const agent = new CasualAgent({ seed: 1 });
    const search = await agent.decide(g.view(0), decisionOf(g), CTX);
    expect(search).toEqual({ kind: 'chooseCards', objects: [g.id('ward')] });
    const applied = applyAction(g.state, 0, search);
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    const asked = applied.state.pending;
    if (asked?.kind !== 'chooseCards') throw new Error(`expected chooseCards, got ${asked?.kind}`);
    expect(asked.purpose).toBe('cast');
    const cast = await agent.decide(getView(applied.state, 0), asked, CTX);
    expect(cast).toEqual({ kind: 'chooseCards', objects: [g.id('ward')] });
    expect(applyAction(applied.state, 0, cast).ok).toBe(true);
    expect(agent.fallbacks).toHaveLength(0);
  });
});
