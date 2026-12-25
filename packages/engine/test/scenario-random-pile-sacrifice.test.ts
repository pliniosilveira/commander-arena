// `sacrificeRandomPile` (CR 700.3 piles, 701.21 sacrifice): in turn order from the controller each player makes piles of their permanents, then one pile of each player is picked at
// random and the permanents of those piles are sacrificed. SYNTHETIC cards.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

/** SYNTHETIC: "Starting with you, each player separates all permanents they control into three piles. Then each player chooses one of their piles at random and sacrifices those permanents." */
const WHIMS = singleFaceCard({
  name: 'SYNTHETIC Fickle Piles',
  manaCost: ['R'],
  types: ['sorcery'],
  colors: ['R'],
  colorIdentity: ['R'],
  oracleText: 'SYNTHETIC random piles.',
  spell: { effect: { kind: 'sacrificeRandomPile', piles: 3 } },
});

const BOARD: Readonly<Record<number, readonly string[]>> = {
  0: ['Mountain', 'Grizzly Bears', 'Sol Ring'],
  1: ['Giant Spider', 'Serra Angel', 'Forest'],
  2: ['Grizzly Bears'],
};

function table(seats: 2 | 3, seed = 1, empty: readonly number[] = []): ScenarioGame {
  let b = scenario({ seats }).define(WHIMS).seed(seed);
  for (let seat = 0; seat < seats; seat += 1) {
    b = b
      .seat(seat)
      .life(20)
      .hand(...(seat === 0 ? [WHIMS.name] : []))
      .battlefield(...(empty.includes(seat) ? [] : (BOARD[seat] ?? [])))
      .battlefield(...(seat === 0 ? ['Mountain'] : []))
      .library('Island', 'Island');
  }
  return b.at('precombatMain', { active: 0 }).build();
}

const cast = (g: ScenarioGame) => {
  g.act(0).cast(WHIMS.name, { pay: true });
  g.passAll();
};
const ids = (g: ScenarioGame, seat: number) =>
  g.state.battlefield.filter((id) => g.state.objects[id]?.controller === seat);
const legalOf = (g: ScenarioGame) => {
  const d = g.state.pending;
  if (d?.kind !== 'chooseCards' || d.purpose !== 'separate') throw new Error('no separation');
  return d;
};
/** Answers each separation with `pick` of the permanents offered. */
function separate(g: ScenarioGame, pick: (legal: readonly string[], pile: number) => string[]) {
  while (g.state.pending?.kind === 'chooseCards') {
    const d = legalOf(g);
    g.choose(d.seat, {
      kind: 'chooseCards',
      objects: pick(d.legal, 4 - (d.pilesLeft ?? 0)) as never,
    });
  }
}

describe('each player makes piles and sacrifices one at random', () => {
  test('the SYNTHETIC card is valid', () => expect(validateCard(WHIMS)).toEqual([]));

  test('three seats: asked in turn order from the caster, two piles each, then the third is what is left', () => {
    const g = table(3);
    cast(g);
    const asked: number[] = [];
    separate(g, (legal) => {
      asked.push(g.state.pending?.seat ?? -1);
      return [legal[0] as string];
    });
    // Seat 2 has one permanent: after it is in pile 1 nothing is left to ask about.
    expect(asked).toEqual([0, 0, 1, 1, 2]);
    g.expect.invariants();
  });

  test('the permanents of one pile of each player are sacrificed, the piles all at once', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const g = table(3, seed);
      cast(g);
      const piles: Record<number, string[][]> = {};
      const before = [0, 1, 2].map((seat) => ids(g, seat));
      const mark = g.mark();
      separate(g, (legal) => {
        const seat = g.state.pending?.seat ?? 0;
        piles[seat] = [...(piles[seat] ?? []), [legal[0] as string]];
        return [legal[0] as string];
      });
      const chosen = g.eventsSince(mark).filter((e) => e.kind === 'randomPileChosen');
      expect(chosen.map((e) => e.seat)).toEqual([0, 1, 2]);
      for (const event of chosen) {
        const seat = event.seat;
        const made = piles[seat] ?? [];
        const rest = (before[seat] ?? []).filter((id) => !made.flat().includes(id));
        const all = [made[0] ?? [], made[1] ?? [], made.length === 2 ? rest : []];
        const gone = (before[seat] ?? []).filter((id) => !ids(g, seat).includes(id));
        expect(gone).toEqual(all[event.pile - 1]);
      }
      g.expect.invariants();
    }
  });

  test('every pile can be picked, and a player with everything in one pile loses all or nothing', () => {
    const seen = new Set<number>();
    for (let seed = 1; seed <= 30; seed += 1) {
      const g = table(2, seed, [1]);
      cast(g);
      const mark = g.mark();
      const before = ids(g, 0).length;
      separate(g, (legal) => [...legal]);
      const event = g.eventsSince(mark).find((e) => e.kind === 'randomPileChosen');
      if (event?.kind !== 'randomPileChosen') throw new Error('no pile');
      seen.add(event.pile);
      expect(ids(g, 0).length).toBe(event.pile === 1 ? 0 : before);
    }
    expect([...seen].sort()).toEqual([1, 2, 3]);
  });

  test('a player with no permanents is not asked', () => {
    const g = table(3, 1, [1, 2]);
    cast(g);
    const asked: number[] = [];
    separate(g, () => {
      asked.push(g.state.pending?.seat ?? -1);
      return [];
    });
    expect(asked).toEqual([0, 0]);
  });

  test('a player who leaves while separating keeps nothing to lose and the others go on', () => {
    const g = table(3);
    cast(g);
    separateUntil(g, 1);
    g.choose(1, { kind: 'concede' });
    separate(g, () => []);
    expect(g.state.resolution).toBeNull();
    g.expect.invariants();
  });
});

function separateUntil(g: ScenarioGame, seat: number) {
  while (g.state.pending?.seat !== seat) {
    const d = legalOf(g);
    g.choose(d.seat, { kind: 'chooseCards', objects: [] });
  }
}
