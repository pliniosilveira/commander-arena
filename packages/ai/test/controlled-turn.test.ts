// The agents when they control another player's turn (CR 723.1) and when they make piles of their permanents (CR 700.3). SYNTHETIC cards.
import { applyAction, type CardDefinition, determinize, getView } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import {
  type Agent,
  CasualAgent,
  GreedyAgent,
  HeuristicAgent,
  RandomLegalAgent,
} from '../src/index';
import { CTX } from './helpers';

const sorcery = (
  name: string,
  oracleText: string,
  spell: CardDefinition['faces'][number]['spell'],
): CardDefinition => ({
  oracleId: null,
  name,
  layout: 'normal',
  faces: [
    {
      name,
      manaCost: ['B'],
      supertypes: [],
      types: ['sorcery'],
      subtypes: [],
      colors: ['B'],
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      oracleText,
      abilities: [],
      spell: spell ?? null,
    },
  ],
  colorIdentity: ['B'],
  support: 'supported',
});

const PUPPET = sorcery('SYNTHETIC Puppet String', 'SYNTHETIC control.', {
  targets: [{ id: 't1', what: { kind: 'player', filter: 'any' } }],
  effect: { kind: 'controlNextTurn', player: { kind: 'target', id: 't1' } },
});
const PILES = sorcery('SYNTHETIC Fickle Piles', 'SYNTHETIC piles.', {
  effect: { kind: 'sacrificeRandomPile', piles: 3 },
});

const AGENTS: readonly (() => Agent)[] = [
  () => new RandomLegalAgent({ seed: 1 }),
  () => new CasualAgent({ seed: 1 }),
  () => new GreedyAgent({ seed: 1 }),
  () => new HeuristicAgent({ seed: 1 }),
];

const table = (card: CardDefinition): ScenarioGame => {
  const g = scenario()
    .define(card)
    .seat(0)
    .hand(card.name)
    .battlefield('Swamp', 'Serra Angel', 'Grizzly Bears', 'Sol Ring', 'Giant Spider', 'Swamp')
    .library('Island', { count: 8 })
    .seat(1)
    .hand('Lightning Bolt', 'Mountain')
    .battlefield('Mountain', 'Grizzly Bears')
    .library('Island', { count: 8 })
    .at('precombatMain', { active: 0 })
    .build();
  return g;
};

describe('agents and another player turn', () => {
  test.each(AGENTS.map((make) => [make().name, make] as const))(
    '%s answers every decision of a turn it controls with a legal action',
    async (_name, make) => {
      const g = table(PUPPET);
      g.act(0).cast(PUPPET.name, { pay: true, targets: [{ player: 1 }] });
      g.passAll();
      let state = g.state;
      const agent = make();
      let controlled = 0;
      const start = state.turn.number;
      for (let i = 0; i < 80 && state.turn.number < start + 2; i += 1) {
        const pending = state.pending;
        if (pending === null) break;
        const view = getView(state, pending.seat);
        const decision = view.pending;
        if (decision === null) throw new Error('no decision');
        const real = state;
        const action = await agent.decide(view, decision, {
          ...CTX,
          sample: () => determinize(real, pending.seat, real.rng),
        });
        if (pending.control === 'turn') {
          controlled += 1;
          if (decision.kind === 'priority' && !(agent instanceof RandomLegalAgent)) {
            expect(action.kind).toBe('pass');
          }
        }
        const applied = applyAction(state, pending.seat, action);
        if (!applied.ok) throw new Error(`${decision.kind}: ${applied.error}`);
        state = applied.state;
      }
      expect(controlled).toBeGreaterThan(0);
      expect(agent.fallbacks ?? []).toEqual([]);
    },
  );

  test('the casual agent spreads its permanents over the three piles', async () => {
    const g = table(PILES);
    g.act(0).cast(PILES.name, { pay: true });
    g.passAll();
    const agent = new CasualAgent({ seed: 1 });
    const sizes: number[] = [];
    let state = g.state;
    while (state.pending?.kind === 'chooseCards' && state.pending.seat === 0) {
      const view = getView(state, 0);
      if (view.pending?.kind !== 'chooseCards') throw new Error('no decision');
      const action = await agent.decide(view, view.pending, CTX);
      if (action.kind !== 'chooseCards') throw new Error('not a choice');
      sizes.push(action.objects.length);
      const applied = applyAction(state, 0, action);
      if (!applied.ok) throw new Error(applied.error);
      state = applied.state;
    }
    expect(sizes).toHaveLength(2);
    // Neither pile takes everything, and something is left for the third.
    expect(sizes.every((n) => n > 0)).toBe(true);
    expect(sizes.reduce((a, b) => a + b, 0)).toBeLessThan(5);
  });
});
