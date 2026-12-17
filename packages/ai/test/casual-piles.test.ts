// CasualAgent and HeuristicAgent answer the two questions of "Reveal the top five cards of your library. An opponent separates those cards into two piles. Put one pile into your
// hand and the other into your graveyard." (D-303, `revealAndSeparate`), on real engine states built with the scenario DSL: as the opponent they split the cards by worth into two
// piles of similar value, as the controller they take the better pile (and, when they separated and an opponent chooses, give it the worse one). Every answer is one the engine lists and
// accepts. The cards are SYNTHETIC (src/cards/fixtures/synthetic-piles.ts) or real fixtures.
import type { Action, GameView, ObjectId } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { pileCardWorth } from '../src/casual-piles';
import { CasualAgent, GreedyAgent, HeuristicAgent, RandomLegalAgent } from '../src/index';
import { answer, expectLegal } from './casual-helpers';
import { ctxFor } from './heuristic-helpers';

const READING = 'SYNTHETIC Pile Reading';
const OFFERING = 'SYNTHETIC Pile Offering';
const TOP = ['Serra Angel', 'Giant Spider', 'Grizzly Bears', 'Lightning Bolt', 'Plains'] as const;
const LABELS = ['a', 'b', 'c', 'd', 'e'] as const;

function opened(card: string, top: readonly string[] = TOP): ScenarioGame {
  const b = scenario().seat(0).hand(card).battlefield('Island', 'Island', 'Island', 'Island');
  for (const [i, name] of top.entries()) b.library(name, { label: LABELS[i] ?? `x${i}` });
  for (let i = 0; i < 3; i++) b.library('Plains');
  const g = b
    .seat(1)
    .library('Island', 'Island')
    .at('precombatMain', { active: 0, turn: 1 })
    .build();
  g.act(0).cast(card, { pay: true });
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

const worthOf = (view: GameView, ids: readonly ObjectId[]): number =>
  ids.reduce((sum, id) => {
    const o = view.pendingCards?.find((c) => c.id === id);
    return sum + (o === undefined ? 0 : pileCardWorth(o));
  }, 0);

describe('as the opponent that separates', () => {
  test.each(agents)('%s deals the cards into two piles of similar worth', async (_name, make) => {
    const g = opened(READING);
    const action = await ask(g, make());
    expect(action.kind).toBe('chooseCards');
    if (action.kind !== 'chooseCards') return;
    expectLegal(g, action);
    const view = g.view(1);
    const all = LABELS.map((l) => g.id(l));
    const first = all.filter((id) => action.objects.includes(id));
    const second = all.filter((id) => !action.objects.includes(id));
    // Worths: Serra Angel 7, Giant Spider 5.5, Grizzly Bears 3, Plains 2, Lightning Bolt 1; dealt best first to the lighter pile.
    expect(Math.abs(worthOf(view, first) - worthOf(view, second))).toBeLessThanOrEqual(1);
    expect(first.length).toBeGreaterThan(0);
    expect(second.length).toBeGreaterThan(0);
  });

  test('the same cards give the same answer every time', async () => {
    const one = await ask(opened(READING), new CasualAgent({ seed: 1 }));
    const two = await ask(opened(READING), new CasualAgent({ seed: 99 }));
    expect(one).toEqual(two);
  });
});

describe('as the controller that chooses', () => {
  test.each(agents)('%s takes the pile worth more into its hand', async (_name, make) => {
    const g = opened(READING);
    // Pile 1: Angel and Bears (7 + 3 = 10); pile 2: Spider, Bolt and Plains (5.5 + 1 + 2 = 8.5).
    g.act(1).chooseCards('a', 'c');
    const action = await ask(g, make());
    expectLegal(g, action);
    const piles = (g.state.pending as { piles?: { first: ObjectId[]; second: ObjectId[] } }).piles;
    const view = g.view(0);
    const better =
      worthOf(view, piles?.second ?? []) > worthOf(view, piles?.first ?? []) ? 'pile2' : 'pile1';
    expect(action).toEqual({ kind: 'chooseOption', option: better });
  });

  test('a clearly better pile wins: all five cards against none', async () => {
    const g = opened(READING);
    g.act(1).chooseCards();
    expect(await answer(g)).toEqual({ kind: 'chooseOption', option: 'pile2' });
  });

  test('a tie takes pile 1', async () => {
    const g = opened(READING, ['Grizzly Bears', 'Grizzly Bears', 'Plains', 'Plains', 'Plains']);
    // Two Bears (3 + 3) against three Plains (2 + 2 + 2).
    g.act(1).chooseCards('a', 'b');
    expect(await answer(g)).toEqual({ kind: 'chooseOption', option: 'pile1' });
  });
});

describe('when the agent separates and an opponent chooses (the controller receives the piles)', () => {
  test('the agent that chooses gives the controller the pile worth less', async () => {
    const g = scenario()
      .seat(0)
      .hand(OFFERING)
      .battlefield('Island', 'Island', 'Island')
      .library('Serra Angel', { label: 'a' })
      .library('Giant Spider', { label: 'b' })
      .library('Grizzly Bears', { label: 'c' })
      .library('Plains', { label: 'd' })
      .library('Plains')
      .seat(1)
      .library('Island', 'Island')
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(OFFERING, { pay: true });
    g.passAll();
    // The controller (seat 0) separates; the opponent (seat 1, the agent) chooses which pile the controller gets: the worse one.
    g.act(0).chooseCards('a');
    const action = await answer(g);
    expectLegal(g, action);
    expect(action).toEqual({ kind: 'chooseOption', option: 'pile1' });
  });
});

describe('exiled cards put onto the battlefield (Boneyard Parley, `separateMovedPiles`)', () => {
  const PARLEY = 'SYNTHETIC Pile Parley';
  const targets = [
    { name: 'Serra Angel', seat: 1 },
    { name: 'Giant Spider', seat: 1 },
    { name: 'Grizzly Bears', seat: 0 },
    { name: 'Llanowar Elves', seat: 0 },
  ];

  /** The cards the pending separation is about. */
  function legalOf(g: ScenarioGame): readonly ObjectId[] {
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error('expected a choice of cards');
    return d.legal;
  }

  /** Seat 0 casts the Parley at four creature cards of two graveyards; the game waits for seat 1 to separate them. */
  function parley(): ScenarioGame {
    const g = scenario()
      .seat(0)
      .hand(PARLEY)
      .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp')
      .graveyard('Grizzly Bears', 'Llanowar Elves')
      .seat(1)
      .graveyard('Serra Angel', 'Giant Spider')
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(PARLEY, { pay: true, targets });
    g.passAll();
    return g;
  }

  test.each(agents)(
    '%s separates the exiled cards into two piles of similar worth',
    async (_name, make) => {
      const g = parley();
      expect(g.state.pending).toMatchObject({ purpose: 'separate', zone: 'exile', seat: 1 });
      const action = await ask(g, make());
      expect(action.kind).toBe('chooseCards');
      if (action.kind !== 'chooseCards') return;
      expectLegal(g, action);
      const view = g.view(1);
      const legal = legalOf(g);
      const first = legal.filter((id) => action.objects.includes(id));
      const second = legal.filter((id) => !action.objects.includes(id));
      // Serra Angel 7, Giant Spider 5.5, Grizzly Bears 3, Llanowar Elves 1.5: 7 + 1.5 against 5.5 + 3.
      expect(Math.abs(worthOf(view, first) - worthOf(view, second))).toBeLessThanOrEqual(1);
      expect(first.length).toBeGreaterThan(0);
      expect(second.length).toBeGreaterThan(0);
    },
  );

  test.each(agents)(
    '%s, the controller, takes the pile worth more onto the battlefield',
    async (_name, make) => {
      const g = parley();
      const legal = legalOf(g);
      const names = (ids: readonly ObjectId[]) =>
        ids.map((id) => g.view(1).exile.find((o) => o.id === id)?.name);
      // Pile 1: Bears and Elves (3 + 1.5); pile 2: Angel and Spider (7 + 5.5).
      const small = legal.filter((id) =>
        ['Grizzly Bears', 'Llanowar Elves'].includes(names([id])[0] ?? ''),
      );
      g.act(1).chooseCards(...small);
      const action = await ask(g, make());
      expectLegal(g, action);
      expect(action).toEqual({ kind: 'chooseOption', option: 'pile2' });
    },
  );

  test('every agent, random and greedy included, answers both questions with an action the engine accepts', async () => {
    for (const make of [
      () => new RandomLegalAgent({ seed: 5 }),
      () => new GreedyAgent({ seed: 5 }),
    ]) {
      const g = parley();
      const first = await ask(g, make());
      // The legal-action list does not enumerate every subset of cards: the engine accepting the answer is the check.
      expect(g.act(1).try.action(first).ok).toBe(true);
      const second = await ask(g, make());
      expectLegal(g, second);
    }
  });
});
