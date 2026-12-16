// Arm for Battle deck (issue 193), group G2: the agent casting a spell that chooses one target and one more for each time it was kicked (Comet Storm, `TargetSpec.countKicks`, CR 702.33c,
// 601.2b-c). The kicks are announced before X and the targets, so the answers have to leave the mana for X and enough different targets: the engine offers no count of kicks above the
// legal targets, and the answer to the targets must have exactly one more than the kicks. Cards are SYNTHETIC (the engine's src/cards/fixtures/synthetic-kick-targets.ts).
import { applyAction } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent, HeuristicAgent } from '../src/index';
import { answer, expectLegal } from './casual-helpers';

const STORM = 'SYNTHETIC Kicked Storm'; // {X}{R}{R} instant, Multikicker {1}
const VOLLEY = 'SYNTHETIC Kicked Volley'; // {R} sorcery, Multikicker {1}: 2 damage to each
const LIBRARY = Array.from({ length: 8 }, () => 'Plains');

/** Seat 0 with the lands and the spell; seats 1 and 2 with creatures to aim at. */
function table(lands: number, spell: string, seats = 3): ScenarioGame {
  const b = scenario({ seats })
    .seat(0)
    .library(...LIBRARY)
    .hand(spell)
    .battlefield('Mountain', { count: lands })
    .seat(1)
    .library(...LIBRARY)
    .battlefield('Giant Spider')
    .battlefield('Llanowar Elves');
  if (seats > 2)
    b.seat(2)
      .library(...LIBRARY)
      .battlefield('Grizzly Bears');
  return b.at('precombatMain', { active: 0 }).build();
}

describe('the answers to the kicks and the targets of a spell that counts them', () => {
  test.each([
    ['the casual agent', () => new CasualAgent({ seed: 1 })],
    ['the heuristic agent', () => new HeuristicAgent({ seed: 1 })],
  ])(
    '%s: the kicks leave mana for X, and the targets are one more than the kicks',
    async (_n, make) => {
      const agent = make();
      const g = table(8, STORM);
      g.act(0).cast(STORM);
      const kicks = await answer(g, agent);
      expect(kicks.kind).toBe('chooseX');
      if (kicks.kind !== 'chooseX') return;
      // Not every land goes into the kicks: X is the damage, and X = 0 does nothing. Eight lands: {R}{R}, then six to share, at most five kicks by the six legal targets, half of those (rounded down).
      expect(kicks.value).toBe(2);
      expectLegal(g, kicks);
      g.act(0).chooseX(kicks.value);
      const x = await answer(g, agent);
      expect(x.kind).toBe('chooseX');
      if (x.kind !== 'chooseX') return;
      expect(x.value).toBeGreaterThanOrEqual(1);
      expectLegal(g, x);
      g.act(0).chooseX(x.value);
      const targets = await answer(g, agent);
      expect(targets.kind).toBe('chooseTargets');
      if (targets.kind !== 'chooseTargets') return;
      expect(targets.targets).toHaveLength(kicks.value + 1);
      expect(new Set(targets.targets.map((t) => JSON.stringify(t))).size).toBe(kicks.value + 1);
      // The engine accepts it (the list of actions does not enumerate every combination of several targets).
      expect(applyAction(g.state, 0, targets).ok).toBe(true);
      // The spell is cast and resolves: every target chosen is dealt X damage, none twice.
      g.act(0).choose(targets);
      g.act(0).payAuto();
      g.passAll();
      for (const seat of [1, 2]) {
        const life = g.view(seat).seats.find((v) => v.id === seat)?.life ?? 40;
        const aimed = targets.targets.some((t) => t.kind === 'player' && t.seat === seat);
        expect(40 - life, `seat ${seat}`).toBe(aimed ? x.value : 0);
      }
    },
  );
});

describe('a spell with no X of its own and the targets there are', () => {
  test('it pays every kick the mana and the targets allow, and aims at as many different targets', async () => {
    const g = table(3, VOLLEY);
    g.act(0).cast(VOLLEY);
    const kicks = await answer(g);
    expect(kicks).toEqual({ kind: 'chooseX', value: 2 });
    g.act(0).chooseX(2);
    const targets = await answer(g);
    if (targets.kind !== 'chooseTargets') throw new Error(`expected targets, got ${targets.kind}`);
    expect(targets.targets).toHaveLength(3);
    expect(applyAction(g.state, 0, targets).ok).toBe(true);
  });

  test('two seats and nothing to aim at but the players: one kick at most, whatever the mana', async () => {
    const g = scenario()
      .seat(0)
      .library(...LIBRARY)
      .hand(VOLLEY)
      .battlefield('Mountain', { count: 6 })
      .seat(1)
      .library(...LIBRARY)
      .build();
    g.act(0).cast(VOLLEY);
    expect(await answer(g)).toEqual({ kind: 'chooseX', value: 1 });
    g.act(0).chooseX(1);
    const targets = await answer(g);
    if (targets.kind !== 'chooseTargets') throw new Error(`expected targets, got ${targets.kind}`);
    expect(targets.targets).toHaveLength(2);
    expect(applyAction(g.state, 0, targets).ok).toBe(true);
  });
});
