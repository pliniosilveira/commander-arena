// Selective Adaptation (issue 200: "Reveal the top seven cards of your library. Choose from among them a card with flying, a card with first strike, and so on ... Put one of the chosen
// cards onto the battlefield, the other chosen cards into your hand, and the rest into your graveyard."): the two kinds of question it asks, a card for a keyword and the one chosen card
// that enters, are the existing `chooseCards` of purpose `lookTake` (no new decision kind). The agents answer them with real engine states: every answer is one the engine accepts, and the
// spell finishes. It lives in tools/ because the AI package may not read the cards package, and the real card is read from the golden corpus through the grammar.
import { readFileSync } from 'node:fs';
import { CasualAgent, HeuristicAgent, RandomLegalAgent } from '@commander-arena/ai';
import {
  createFixtureRegistry,
  fromGoldenCard,
  importCard,
  parseGolden,
} from '@commander-arena/cards';
import { applyAction, getView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';

const cards = parseGolden(
  readFileSync(
    new URL('../../packages/cards/test/fixtures/corpus/golden.jsonl', import.meta.url),
    'utf8',
  ),
);
const golden = cards.find((c) => c.name === 'Selective Adaptation');
if (golden === undefined) throw new Error('Selective Adaptation is not in the golden corpus');
const imported = importCard(fromGoldenCard(golden), undefined, createFixtureRegistry({}));

const CTX = { budgetMs: 1000, now: () => 0 };
const FILLER = Array.from({ length: 12 }, () => 'Island');

/** The spell cast with real cards on top: Serra Angel (flying, vigilance), Giant Spider (reach), Llanowar Elves, Grizzly Bears. */
function asked() {
  const g = scenario({ seats: 3 })
    .define(imported.definition)
    .seat(0)
    .hand('Selective Adaptation')
    .pool('CCCCGG')
    .library('Serra Angel', 'Giant Spider', 'Llanowar Elves', 'Grizzly Bears', ...FILLER)
    .seat(1)
    .library(...FILLER)
    .seat(2)
    .library(...FILLER)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
  g.act(0).cast('Selective Adaptation', { pay: true });
  g.passAll();
  return g;
}

const agents = {
  CasualAgent: () => new CasualAgent({ seed: 3 }),
  HeuristicAgent: () => new HeuristicAgent({ seed: 3 }),
  RandomLegalAgent: () => new RandomLegalAgent({ seed: 3 }),
};

describe('the agents answer the questions of Selective Adaptation', () => {
  test('the real card is supported', () => {
    expect(imported.support.status).toBe('supported');
  });

  for (const [name, make] of Object.entries(agents)) {
    test(`${name}: every answer is accepted and the spell finishes`, async () => {
      const g = asked();
      let state = g.state;
      const agent = make();
      let questions = 0;
      while (state.pending?.kind === 'chooseCards') {
        const view = getView(state, state.pending.seat);
        if (view.pending === null) throw new Error('the seat does not see its question');
        const action = await agent.decide(view, view.pending, CTX);
        const r = applyAction(state, state.pending.seat, action);
        expect(r.ok, JSON.stringify(action)).toBe(true);
        if (!r.ok) return;
        state = r.state;
        questions += 1;
        expect(questions).toBeLessThan(5);
      }
      // Serra Angel is the only card with flying and Giant Spider the only one with reach, so the one question is which of the two enters the battlefield.
      expect(questions).toBe(1);
      const zones = Object.values(state.objects)
        .filter((o) => o.owner === 0)
        .map((o) => `${o.card}:${o.zone}`);
      expect(zones.filter((z) => z.endsWith(':battlefield'))).toHaveLength(1);
      expect(state.pending).toMatchObject({ kind: 'priority' });
    });
  }
});
