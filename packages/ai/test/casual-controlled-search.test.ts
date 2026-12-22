// The agent controls an opponent's search (Opposition Agent, CR 723.2, 723.5): the decision it is asked is the opponent's library, with `control: 'search'`. Every agent answers it with a
// legal answer; the CasualAgent (and the HeuristicAgent and GreedyAgent, which use its handlers) finds the best cards when the cards go to exile for it to play (CR 609.4b), and as few as it
// must otherwise. The cards are SYNTHETIC (the engine's `synthetic-opposition-agent.ts`) or real fixtures.
import { applyAction, type ChooseCardsDecision } from '@commander-arena/engine';
import {
  type ScenarioGame,
  SYNTHETIC_OPPOSITION_AGENT_LIST,
  scenario,
} from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import {
  type Agent,
  CasualAgent,
  GreedyAgent,
  HeuristicAgent,
  RandomLegalAgent,
} from '../src/index';
import { CTX } from './helpers';

const AGENT = 'SYNTHETIC Opposition Agent';
const CONTROL_ONLY = 'SYNTHETIC Control Agent';
const TUTOR = 'SYNTHETIC Instant Tutor';
const CREATURE_TUTOR = 'SYNTHETIC Instant Creature Tutor';
const FILLER = Array.from({ length: 6 }, () => 'Plains');

/** A two-seat scenario with the cards of the Agent fixtures defined (they are not in the pools of the seeded games). */
function table(): ReturnType<typeof scenario> {
  const b = scenario({ seats: 2 });
  for (const card of SYNTHETIC_OPPOSITION_AGENT_LIST) b.define(card);
  return b;
}

/** Seat 0 has the Agent; seat 1 casts a tutor and its library holds a Forest, Grizzly Bears (mana value 2), Giant Spider (4) and Plains. Returns the game at seat 0's choice. */
function controlled(agent = AGENT, tutor = TUTOR): ScenarioGame {
  const g = table()
    .seat(0)
    .battlefield(agent)
    .library(...FILLER)
    .seat(1)
    .hand(tutor)
    .battlefield('Island', 'Island')
    .library('Forest', { label: 'forest' })
    .library('Grizzly Bears', { label: 'bears' })
    .library('Giant Spider', { label: 'spider' })
    .library(...FILLER)
    .at('precombatMain', { active: 1, turn: 3 })
    .build();
  g.act(1).cast(tutor, { pay: true });
  g.passAll();
  return g;
}

function decisionOf(g: ScenarioGame): ChooseCardsDecision {
  const d = g.state.pending;
  if (d?.kind !== 'chooseCards') throw new Error(`expected chooseCards, got ${d?.kind}`);
  return d;
}

describe('every agent answers the controlled search with an answer the engine accepts', () => {
  test('RandomLegalAgent: 40 seeds', async () => {
    const g = controlled();
    const d = decisionOf(g);
    expect(d.control).toBe('search');
    for (let seed = 1; seed <= 40; seed += 1) {
      const agent = new RandomLegalAgent({ seed });
      const action = await agent.decide(g.view(0), d, CTX);
      expect(applyAction(g.state, 0, action).ok, `seed ${seed}`).toBe(true);
      expect(agent.fallbacks, `seed ${seed}`).toHaveLength(0);
    }
  });

  test.each([
    ['CasualAgent', (): Agent => new CasualAgent({ seed: 1 })],
    ['GreedyAgent', (): Agent => new GreedyAgent({ seed: 1 })],
    ['HeuristicAgent', (): Agent => new HeuristicAgent({ seed: 1 })],
  ])('%s', async (_name, make) => {
    for (const [agentCard, tutor] of [
      [AGENT, TUTOR],
      [CONTROL_ONLY, TUTOR],
      [AGENT, CREATURE_TUTOR],
    ] as const) {
      const g = controlled(agentCard, tutor);
      const action = await make().decide(g.view(0), decisionOf(g), CTX);
      expect(action.kind).toBe('chooseCards');
      expect(applyAction(g.state, 0, action).ok, `${agentCard} ${tutor}`).toBe(true);
    }
  });
});

describe('the CasualAgent finds what it may play, the best first', () => {
  test('"a card" exiled for the agent: the most expensive card', async () => {
    const g = controlled();
    const action = await new CasualAgent({ seed: 1 }).decide(g.view(0), decisionOf(g), CTX);
    expect(action).toEqual({ kind: 'chooseCards', objects: [g.id('spider')] });
  });

  test('a creature search: the most expensive creature', async () => {
    const g = controlled(AGENT, CREATURE_TUTOR);
    const action = await new CasualAgent({ seed: 1 }).decide(g.view(0), decisionOf(g), CTX);
    expect(action).toEqual({ kind: 'chooseCards', objects: [g.id('spider')] });
  });

  test('control without exile: "a card" must be found, and the agent denies the opponent the best: the cheapest', async () => {
    const g = controlled(CONTROL_ONLY);
    const d = decisionOf(g);
    expect(d.foundExiled).toBeUndefined();
    const action = await new CasualAgent({ seed: 1 }).decide(g.view(0), d, CTX);
    // The cheapest card of the library is a land worth less than a spell; the engine accepts it.
    expect(action).toEqual({ kind: 'chooseCards', objects: [expect.any(String)] });
    expect(action.kind === 'chooseCards' && action.objects[0]).not.toBe(g.id('spider'));
    expect(applyAction(g.state, 0, action).ok).toBe(true);
  });

  test('control without exile and a quality: nothing need be found, so the agent finds nothing', async () => {
    const g = controlled(CONTROL_ONLY, CREATURE_TUTOR);
    const action = await new CasualAgent({ seed: 1 }).decide(g.view(0), decisionOf(g), CTX);
    expect(action).toEqual({ kind: 'chooseCards', objects: [] });
  });
});

describe('the cards found can be played by the agent that controlled the search', () => {
  test('after the exile, the CasualAgent casts the Spider from exile with Mountains (CR 609.4b)', async () => {
    const g = table()
      .seat(0)
      .battlefield(AGENT, 'Mountain', 'Mountain', 'Mountain', 'Mountain')
      .library(...FILLER)
      .seat(1)
      .hand(TUTOR)
      .battlefield('Island', 'Island')
      .library('Giant Spider', { label: 'spider' })
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).pass();
    g.act(1).cast(TUTOR, { pay: true });
    g.passAll();
    const agent = new CasualAgent({ seed: 1 });
    g.choose(0, await agent.decide(g.view(0), decisionOf(g), CTX));
    expect(g.find({ name: 'Giant Spider', zone: 'exile', seat: 1 })).toHaveLength(1);
    // Seat 0 holds priority in its own main phase with the Spider castable.
    const view = g.view(0);
    const options = view.pending?.kind === 'priority' ? view.pending.options : [];
    expect(
      options.some(
        (o) =>
          o.kind === 'castSpell' &&
          o.object === g.object({ name: 'Giant Spider', zone: 'exile', seat: 1 }).id,
      ),
    ).toBe(true);
  });
});
