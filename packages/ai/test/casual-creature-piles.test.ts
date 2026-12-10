// CasualAgent and HeuristicAgent answer the two questions of "Each opponent separates the creatures they control into two piles. For each opponent, you choose one of their piles. Each
// opponent sacrifices the creatures in their chosen pile." (`opponentsSacrificePile`, Make an Example; CR 700.3, 701.21): as the opponent they deal their creatures into two piles of
// similar worth, as the controller they choose the pile that is worth more. Every answer is one the engine lists and accepts. The sorcery is SYNTHETIC; the creatures are real fixtures.
import type { Action, CardDefinition, ObjectId } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { pileCardWorth } from '../src/casual-piles';
import { CasualAgent, HeuristicAgent } from '../src/index';
import { expectLegal } from './casual-helpers';
import { ctxFor } from './heuristic-helpers';

/** A SYNTHETIC sorcery (the shape of the engine's fixture builder, which is not part of the public API). */
const EXAMPLE: CardDefinition = {
  oracleId: null,
  name: 'SYNTHETIC AI Example',
  layout: 'normal',
  faces: [
    {
      name: 'SYNTHETIC AI Example',
      manaCost: ['1'],
      supertypes: [],
      types: ['sorcery'],
      subtypes: [],
      colors: [],
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      oracleText: 'SYNTHETIC: each opponent separates their creatures into piles.',
      abilities: [],
      spell: { effect: { kind: 'opponentsSacrificePile' } },
    },
  ],
  colorIdentity: [],
  support: 'supported',
};

const BOARD = ['Serra Angel', 'Giant Spider', 'Grizzly Bears', 'Llanowar Elves'] as const;

function opened(): ScenarioGame {
  const b = scenario().define(EXAMPLE).seat(0).hand(EXAMPLE.name).battlefield('Island', 'Island');
  b.library('Plains', 'Plains');
  b.seat(1).library('Island', 'Island');
  for (const name of BOARD) b.battlefield(name);
  const g = b.at('precombatMain', { active: 0, turn: 1 }).build();
  g.act(0).cast(EXAMPLE.name, { pay: true });
  g.passAll();
  return g;
}

const agents: readonly [string, () => { decide: CasualAgent['decide'] }][] = [
  ['casual', () => new CasualAgent({ seed: 1 })],
  ['heuristic', () => new HeuristicAgent({ seed: 3 })],
];

async function ask(g: ScenarioGame, agent: { decide: CasualAgent['decide'] }): Promise<Action> {
  const seat = g.state.pending?.seat ?? 0;
  const view = g.view(seat);
  if (view.pending === null) throw new Error('the seat does not see its decision');
  return agent.decide(view, view.pending, ctxFor(g, { withSample: false }));
}

describe.each(agents)('%s agent and the piles of creatures', (_name, make) => {
  test('as the opponent that separates it makes two piles of similar worth, with a legal answer', async () => {
    const g = opened();
    g.expect.pending('chooseCards', 1);
    const action = await ask(g, make());
    expectLegal(g, action);
    if (action.kind !== 'chooseCards') throw new Error('not a choice of cards');
    const view = g.view(1);
    const worth = (ids: readonly ObjectId[]) =>
      ids.reduce((sum, id) => {
        const o = view.pendingCards?.find((c) => c.id === id);
        return sum + (o === undefined ? 0 : pileCardWorth(o));
      }, 0);
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error('no separation');
    const first = worth(action.objects);
    const second = worth(d.legal.filter((id) => !action.objects.includes(id)));
    // Both piles hold something, and neither is worth more than twice the other.
    expect(action.objects.length).toBeGreaterThan(0);
    expect(action.objects.length).toBeLessThan(d.legal.length);
    expect(Math.max(first, second)).toBeLessThan(2 * Math.min(first, second));
  });

  test('as the controller it chooses the pile that is worth more', async () => {
    const g = opened();
    // Seat 1 puts only the Angel in pile 1.
    g.act(1).chooseCards({ name: 'Serra Angel', seat: 1 });
    g.expect.pending('chooseOption', 0);
    const action = await ask(g, make());
    expectLegal(g, action);
    expect(action).toEqual({ kind: 'chooseOption', option: 'pile2' });
  });

  test('the whole spell plays out: the creatures of the pile chosen are sacrificed', async () => {
    const g = opened();
    const sep = await ask(g, make());
    expectLegal(g, sep);
    if (sep.kind !== 'chooseCards') throw new Error('not a choice of cards');
    const nameOf = (id: ObjectId) => g.view(1).battlefield.find((o) => o.id === id)?.name ?? '';
    g.act(1).chooseCards(...sep.objects.map((id) => ({ name: nameOf(id), seat: 1 })));
    const pick = await ask(g, make());
    expectLegal(g, pick);
    if (pick.kind !== 'chooseOption') throw new Error('not a pile choice');
    g.act(0).chooseOption(pick.option);
    const left = BOARD.filter((n) => g.find({ name: n, zone: 'battlefield', seat: 1 }).length > 0);
    expect(left.length).toBeGreaterThan(0);
    expect(left.length).toBeLessThan(BOARD.length);
  });
});
