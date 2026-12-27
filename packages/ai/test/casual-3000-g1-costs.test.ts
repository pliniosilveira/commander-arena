// CasualAgent and RandomLegalAgent with the costs that return a permanent (web-slinging, CR 702.188a; "return an Island you control", CR 118.9) and with cleave (CR 702.148a):
// they cast only what the engine lists and answer the choice of the permanent returned. The cards are SYNTHETIC, defined here.
import {
  type Action,
  type AlternativeCost,
  type CardDefinition,
  syntheticCard,
} from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { type Agent, CasualAgent, HeuristicAgent, RandomLegalAgent } from '../src/index';
import { CTX } from './helpers';

/** The engine's synthetic Flash Gain (an instant) with its name, cost, spell and alternative cost replaced. */
function instant(
  name: string,
  manaCost: string[],
  alternative: AlternativeCost,
  spell: unknown,
): CardDefinition {
  const base = syntheticCard('SYNTHETIC Flash Gain');
  const face = base.faces[0];
  if (face === undefined) throw new Error('no face');
  return {
    ...base,
    name,
    faces: [
      {
        ...face,
        name,
        manaCost,
        types: ['instant'],
        oracleText: name,
        abilities: [],
        alternativeCosts: [alternative],
        spell,
      },
    ],
  } as CardDefinition;
}

const LOSE = { effect: { kind: 'loseLife', player: { kind: 'eachOpponent' }, amount: 3 } };

const DAZED = instant(
  'SYNTHETIC Island Instead',
  ['3', 'U'],
  {
    kind: 'returnPermanents',
    cost: [{ kind: 'mana', symbols: ['0'] }],
    filter: { subtypes: ['Island'] },
  },
  LOSE,
);

const SLUNG = instant(
  'SYNTHETIC Web Instant',
  ['3', 'W'],
  { kind: 'webSlinging', cost: [{ kind: 'mana', symbols: ['W'] }] },
  LOSE,
);

const destroy = (tapped: boolean) => ({
  targets: [
    {
      id: 't1',
      what: {
        kind: 'object',
        filter: { zone: 'battlefield', types: ['creature'], ...(tapped ? { tapped: true } : {}) },
      },
    },
  ],
  effect: { kind: 'destroy', objects: { kind: 'target', id: 't1' } },
});

const CLEAVER = instant(
  'SYNTHETIC Cleaver',
  ['B'],
  {
    kind: 'cleave',
    cost: [{ kind: 'mana', symbols: ['1', 'B'] }],
    spell: destroy(false) as never,
  },
  destroy(true),
);

/** Lets `agent` answer seat 0's decisions until the card is no longer in hand or being cast; every answer is one the engine lists. */
async function play(g: ScenarioGame, agent: Agent, name: string): Promise<Action[]> {
  const card = g.id(name);
  const actions: Action[] = [];
  for (let i = 0; i < 12; i += 1) {
    const decision = g.state.pending;
    if (decision === null || decision.seat !== 0) break;
    if (actions.length > 0 && decision.kind === 'priority') break;
    const view = g.view(0);
    if (view.pending === null) throw new Error('the seat does not see its decision');
    const action = await agent.decide(view, view.pending, CTX);
    expect(JSON.stringify(g.legalActions(0))).toContain(JSON.stringify(action));
    actions.push(action);
    g.choose(0, action);
    if (action.kind === 'pass') break;
  }
  expect(g.state.objects[card]?.zone).not.toBe('hand');
  return actions;
}

const board = (card: CardDefinition, mine: (s: ReturnType<typeof scenario>) => unknown) => {
  const s = scenario({ seats: 3 }).define(card).seat(0).hand(card.name);
  mine(s as never);
  return (s as ReturnType<typeof scenario>)
    .seat(1)
    .battlefield('Grizzly Bears')
    .seat(2)
    .at('precombatMain', { active: 0 })
    .build();
};

describe('costs that return a permanent, and cleave', () => {
  test('CasualAgent returns an Island when it cannot pay the mana cost', async () => {
    const g = board(DAZED, (s) => s.battlefield('Island'));
    const actions = await play(g, new CasualAgent({ seed: 1 }), DAZED.name);
    expect(actions[0]).toMatchObject({ kind: 'castSpell', alternative: 'returnPermanents' });
    g.expect.zone('Island', 'hand');
  });

  test('CasualAgent web-slings, returning a tapped creature', async () => {
    const g = board(SLUNG, (s) => {
      s.battlefield('Plains');
      s.battlefield('Grizzly Bears', { tapped: true, label: 'mine' });
    });
    const actions = await play(g, new CasualAgent({ seed: 1 }), SLUNG.name);
    expect(actions[0]).toMatchObject({ kind: 'castSpell', alternative: 'webSlinging' });
  });

  test('CasualAgent cleaves when the printed spell has no target', async () => {
    const g = board(CLEAVER, (s) => s.battlefield('Swamp', 'Swamp'));
    const actions = await play(g, new CasualAgent({ seed: 1 }), CLEAVER.name);
    expect(actions[0]).toMatchObject({ kind: 'castSpell', alternative: 'cleave' });
  });

  test('RandomLegalAgent and HeuristicAgent are only offered answers the engine accepts', async () => {
    for (let seed = 1; seed <= 10; seed += 1) {
      for (const card of [DAZED, SLUNG, CLEAVER]) {
        const g = board(card, (s) => {
          s.battlefield('Island', 'Plains', 'Swamp', 'Swamp');
          s.battlefield('Grizzly Bears', { tapped: true, label: 'mine' });
        });
        const agent = seed > 5 ? new HeuristicAgent({ seed }) : new RandomLegalAgent({ seed });
        for (let i = 0; i < 25 && g.state.pending !== null; i += 1) {
          const seat = g.state.pending.seat;
          const view = g.view(seat);
          if (view.pending === null) break;
          g.choose(seat, await agent.decide(view, view.pending, CTX));
        }
        g.expect.invariants();
      }
    }
  });
});
