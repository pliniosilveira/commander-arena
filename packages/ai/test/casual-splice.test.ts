// Splice onto Arcane (CR 702.47a, 601.2b): how every agent answers "which cards do you splice onto this spell?". The decision is built from real engine states with the scenario DSL
// and SYNTHETIC cards (engine/src/cards/fixtures/synthetic-splice.ts). The agents only ever send answers the engine lists, the CasualAgent (and so the Greedy and Heuristic agents, which
// inherit its handler) splices what does something besides add mana, and never a card whose text is only mana.
import type { Action } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { splicesOnlyMana } from '../src/casual-splice';
import { CasualAgent, GreedyAgent, HeuristicAgent, RandomLegalAgent } from '../src/index';
import { CTX } from './helpers';

const HOST = 'SYNTHETIC Arcane Draw';
const RITUAL = 'SYNTHETIC Splice Ritual'; // {1}{R}, adds {R}{R}{R}, splice {1}{R}
const LIFE = 'SYNTHETIC Splice Life'; // gains 1 life, splice {1}
const STUDY = 'SYNTHETIC Splice Study'; // draws a card, splice {U}

function game(hand: readonly string[], islands: number, mountains: number): ScenarioGame {
  const g = scenario()
    .seat(0)
    .life(20)
    .hand(HOST, ...hand)
    .battlefield('Island', { count: islands })
    .battlefield('Mountain', { count: mountains })
    .library('Plains', 'Plains', 'Plains')
    .seat(1)
    .library('Plains', 'Plains', 'Plains')
    .build();
  g.act(0).cast(HOST);
  expect(g.state.pending).toMatchObject({ kind: 'chooseCards', purpose: 'splice' });
  return g;
}

const AGENTS = [
  ['RandomLegalAgent', (seed: number) => new RandomLegalAgent({ seed })],
  ['CasualAgent', (seed: number) => new CasualAgent({ seed })],
  ['GreedyAgent', (seed: number) => new GreedyAgent({ seed })],
  ['HeuristicAgent', (seed: number) => new HeuristicAgent({ seed })],
] as const;

async function answer(
  g: ScenarioGame,
  make: (seed: number) => { decide: CasualAgent['decide'] },
  seed = 1,
): Promise<Action> {
  const view = g.view(0);
  if (view.pending === null) throw new Error('the seat does not see its decision');
  return make(seed).decide(view, view.pending, CTX);
}

describe('every agent answers the splice question with an answer the engine lists', () => {
  for (const [name, make] of AGENTS) {
    test(name, async () => {
      for (let seed = 1; seed <= 12; seed += 1) {
        const g = game([RITUAL, LIFE, STUDY], 2, 3);
        const action = await answer(g, make, seed);
        expect(JSON.stringify(g.legalActions(0)), `${name} seed ${seed}`).toContain(
          JSON.stringify(action),
        );
        // And the cast goes on with it.
        g.choose(action);
        expect(g.state.casting?.stage).not.toBe('splice');
      }
    });
  }
});

describe('the CasualAgent (and the agents that inherit its handler)', () => {
  for (const [name, make] of AGENTS.slice(1)) {
    test(`${name} splices a card that does something besides mana`, async () => {
      const g = game([LIFE], 1, 2);
      expect(await answer(g, make)).toEqual({
        kind: 'chooseCards',
        objects: [g.id({ name: LIFE, zone: 'hand' })],
      });
    });

    test(`${name} never splices a card whose text is only mana`, async () => {
      const g = game([RITUAL], 1, 2);
      expect(await answer(g, make)).toEqual({ kind: 'chooseCards', objects: [] });
    });

    test(`${name} takes the payable set with the most cards that do something`, async () => {
      // Three mana: the ritual or the life card could be spliced, not both; four with the study card: life and study fit together.
      const g = game([RITUAL, LIFE, STUDY], 2, 2);
      const action = await answer(g, make);
      expect(action).toMatchObject({ kind: 'chooseCards' });
      const objects = action.kind === 'chooseCards' ? action.objects : [];
      const ritual = g.id({ name: RITUAL, zone: 'hand' });
      expect(objects).not.toContain(ritual);
      expect(objects).toHaveLength(2);
    });
  }
});

describe('what a card with splice only adds as mana', () => {
  test.each([
    ['Add {R}{R}{R}.\nSplice onto Arcane {1}{R} (As you cast an Arcane spell, you may...)', true],
    ['Add {G}.\nSplice onto Arcane {G}', true],
    ['Draw a card.\nSplice onto Arcane {U}', false],
    ['Add {R}{R}{R}. You gain 1 life.\nSplice onto Arcane {1}{R}', false],
    ['Splice onto Arcane {1}{R}', false],
  ])('%s', (text, expected) => {
    expect(splicesOnlyMana(text)).toBe(expected);
  });
});
