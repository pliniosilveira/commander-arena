// The agents and "For each {B} in a cost, you may pay 2 life rather than pay that mana." (`payLifeForColoredMana`, K'rrik, Son of Yawgmoth; SYNTHETIC cards of the engine fixtures
// `synthetic-life-for-mana.ts`). The engine lists a spell the player can pay for only with life, and payment is the ordinary `payAuto`. Checked on real engine states: every answer is one the
// engine lists and accepts; the CasualAgent pays life for a spell while its life is plentiful and not when it would be left at or below 10 (as for any life it pays), and never holds back
// a spell its mana pays by itself; whole turns with the cards finish without a rejected action, and the life never reaches 0 by an automatic payment (CR 119.4).
import { getLegalActions } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent, HeuristicAgent, RandomLegalAgent } from '../src/index';
import { answerFor, expectLegal, sameAction } from './casual-helpers';
import { askHeuristic } from './heuristic-helpers';

const LORD = 'SYNTHETIC Life Lord';
const BEAR = 'SYNTHETIC Black Bear'; // {B}{B}
const BRUTE = 'SYNTHETIC Black Brute'; // {2}{B}{B}
const LIBRARY = Array.from({ length: 12 }, () => 'Island');

const agents: readonly [string, () => { decide: CasualAgent['decide'] }][] = [
  ['random', () => new RandomLegalAgent({ seed: 3 })],
  ['casual', () => new CasualAgent({ seed: 3 })],
  ['heuristic', () => new HeuristicAgent({ seed: 3 })],
];

/** Seat 0 holds the spells with the Lord and `lands` untapped, at `life`. */
function table(life: number, hand: readonly string[], lands: readonly string[]): ScenarioGame {
  const b = scenario()
    .seed(2)
    .seat(0)
    .life(life)
    .hand(...hand)
    .battlefield(LORD);
  if (lands.length > 0) b.battlefield(...lands);
  return b
    .library(...LIBRARY)
    .seat(1)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
}

const casts = (g: ScenarioGame, name: string): boolean =>
  getLegalActions(g.state, 0).some((a) => a.kind === 'castSpell' && g.object(name).id === a.object);

describe('a spell only the life pays for', () => {
  test('the engine lists it', () => {
    const g = table(40, [BEAR], []);
    expect(casts(g, BEAR)).toBe(true);
  });

  test('the CasualAgent casts it while its life stays above 10, and the payment is 2 life for each {B}', async () => {
    const g = table(40, [BEAR], []);
    const action = await answerFor(g);
    expect(action.kind).toBe('castSpell');
    expectLegal(g, action);
    g.choose(0, action);
    g.act(0).payAuto();
    g.expect.life(0, 36);
  });

  test('the CasualAgent keeps its life when paying would leave it at or below 10', async () => {
    const g = table(14, [BEAR], []);
    expect(casts(g, BEAR)).toBe(true);
    const action = await answerFor(g);
    expect(action.kind).not.toBe('castSpell');
    expectLegal(g, action);
    const ok = table(15, [BEAR], []);
    expect((await answerFor(ok)).kind).toBe('castSpell');
  });

  test('a spell its mana pays is cast at any life, and no life is paid', async () => {
    const g = table(6, [BEAR], ['Swamp', 'Swamp']);
    const action = await answerFor(g);
    expect(action.kind).toBe('castSpell');
    g.choose(0, action);
    g.act(0).payAuto();
    g.expect.life(0, 6);
  });

  test('the generic part of the cost is still mana: with life only, {2}{B}{B} is not offered', () => {
    expect(casts(table(40, [BRUTE], []), BRUTE)).toBe(false);
  });

  test.each(agents)('the %s agent answers with an action the engine lists', async (_n, make) => {
    const g = table(40, [BEAR], ['Swamp']);
    const view = g.view(0);
    if (view.pending === null) throw new Error('nothing pending');
    const action = await make().decide(view, view.pending, { budgetMs: 1000, now: () => 0 });
    expect(getLegalActions(g.state, 0).some((a) => sameAction(a, action))).toBe(true);
  });

  test('the heuristic agent answers with an action the engine lists', async () => {
    expectLegal(table(40, [BEAR], ['Swamp']), await askHeuristic(table(40, [BEAR], ['Swamp'])));
  });
});

describe('whole turns by the agents', () => {
  const play = async (g: ScenarioGame, agent: { decide: CasualAgent['decide'] }) => {
    for (let i = 0; i < 150 && g.state.pending !== null && g.state.result === null; i += 1) {
      const decision = g.state.pending;
      const view = g.view(decision.seat);
      if (view.pending === null) break;
      const a = await agent.decide(view, view.pending, { budgetMs: 1000, now: () => 0 });
      const sampled = ['declareAttackers', 'declareBlockers', 'assignDamage'].includes(
        decision.kind,
      );
      if (!sampled) {
        expect(getLegalActions(g.state, decision.seat).some((x) => sameAction(x, a))).toBe(true);
      }
      g.choose(decision.seat, a);
    }
  };

  test.each(agents)(
    'the %s agent plays turns with the Lord and black spells, at a life where paying matters, without a rejected action',
    async (_name, make) => {
      for (const life of [3, 12, 40]) {
        for (let seed = 0; seed < 4; seed += 1) {
          const g = scenario()
            .seed(seed)
            .seat(0)
            .life(life)
            .hand(BEAR, BRUTE, BEAR, 'SYNTHETIC Cheap Black Bear')
            .battlefield(LORD)
            .battlefield('Swamp', { count: 2 })
            .library(...LIBRARY)
            .seat(1)
            .life(40)
            .library(...LIBRARY)
            .at('precombatMain', { active: 0, turn: 3 })
            .build();
          await play(g, make());
          expect(g.state.seats[0]?.life ?? 0).toBeGreaterThan(0);
          g.expect.invariants();
        }
      }
    },
    // Twelve whole games take about five seconds alone, more on a loaded runner.
    60_000,
  );
});
