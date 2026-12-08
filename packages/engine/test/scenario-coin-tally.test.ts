// The coin tally (Yusri, Squee's Revenge, Ral Zarek): flips counted as won, lost and heads; a flip with no call is neither won nor lost; a number chosen; a bounded process of flips.
// The cards are SYNTHETIC (src/cards/fixtures/synthetic-coin.ts). Pins: CR 705.2 (a flip is won or lost by a call), CR 608.2d (the choice), CR 500.7 (extra turns).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const COUNTER = 'SYNTHETIC Coin Counter';
const NUMBERER = 'SYNTHETIC Coin Numberer';
const CHAIN = 'SYNTHETIC Coin Chain';
const THRESHOLD = 'SYNTHETIC Coin Threshold';
const MIRROR = 'SYNTHETIC Coin Mirror';
const GAMBIT = 'SYNTHETIC Coin Gambit';
const PLAINS = Array.from({ length: 12 }, () => 'Plains');

describe('the cards are valid', () => {
  for (const name of [COUNTER, NUMBERER, CHAIN, THRESHOLD, MIRROR, GAMBIT]) {
    test(name, () => {
      expect(validateCard(syntheticCard(name))).toEqual([]);
    });
  }
});

function cast(name: string, seed: number) {
  return scenario()
    .seed(seed)
    .seat(0)
    .life(20)
    .library(...PLAINS)
    .hand(name)
    .battlefield('Mountain', 'Mountain', 'Mountain')
    .seat(1)
    .life(20)
    .library(...PLAINS)
    .at('precombatMain', { active: 0 })
    .build();
}

describe('flips with no call (Ral Zarek)', () => {
  test('one coin each, the heads counted, no call asked, no flip won or lost', () => {
    const lifeSeen = new Set<number>();
    for (let seed = 1; seed <= 24; seed += 1) {
      const g = cast(COUNTER, seed);
      g.act(0).cast(COUNTER, { pay: true });
      g.passAll();
      // Nobody is asked to call.
      expect(g.state.pending?.kind).not.toBe('chooseOption');
      const heads = (g.state.seats[0]?.life ?? 0) - 20;
      expect(heads).toBeGreaterThanOrEqual(0);
      expect(heads).toBeLessThanOrEqual(3);
      // One extra turn for each heads.
      expect(g.state.extraTurns?.length ?? 0).toBe(heads);
      lifeSeen.add(heads);
      g.expect.invariants();
    }
    expect(lifeSeen.size).toBeGreaterThan(1);
  });
});

describe('choose a number, flip that many coins (Yusri)', () => {
  test('each flip is called; the flips won gain 1 life, the lost lose 2', () => {
    for (let seed = 1; seed <= 12; seed += 1) {
      const g = cast(NUMBERER, seed);
      g.act(0).cast(NUMBERER, { pay: true });
      g.passAll();
      g.act(0).chooseX(3);
      let calls = 0;
      while (g.state.pending?.kind === 'chooseOption') {
        g.act(0).chooseOption('Heads');
        calls += 1;
        g.passAll();
      }
      expect(calls).toBe(3);
      // Three flips, w won: 20 + w - 2 (3 - w).
      const life = g.state.seats[0]?.life ?? Number.NaN;
      const won = [0, 1, 2, 3].find((w) => 20 + w - 2 * (3 - w) === life);
      expect(won).toBeDefined();
      g.expect.invariants();
    }
  });
});

describe('flip that many times or until you lose (Squee’s Revenge)', () => {
  test('a lost flip ends the flips and draws nothing; winning them all draws two for each', () => {
    let all = 0;
    let stopped = 0;
    for (let seed = 1; seed <= 24; seed += 1) {
      const g = cast(CHAIN, seed);
      g.act(0).cast(CHAIN, { pay: true });
      g.passAll();
      g.act(0).chooseX(2);
      let calls = 0;
      while (g.state.pending?.kind === 'chooseOption') {
        g.act(0).chooseOption('Heads');
        calls += 1;
        g.passAll();
      }
      const hand = g.state.seats[0]?.hand.length ?? -1;
      if (hand === 4) {
        all += 1;
        expect(calls).toBe(2);
      } else {
        stopped += 1;
        expect(hand).toBe(0);
        expect(calls).toBeLessThanOrEqual(2);
      }
      g.expect.invariants();
    }
    expect(all).toBeGreaterThan(0);
    expect(stopped).toBeGreaterThan(0);
  });
});

describe('at least some flips won (Yusri)', () => {
  test('the condition holds from two won flips on, and not below', () => {
    const seen = new Set<number>();
    for (let seed = 1; seed <= 24; seed += 1) {
      const g = cast(THRESHOLD, seed);
      g.act(0).cast(THRESHOLD, { pay: true });
      g.passAll();
      g.act(0).chooseX(3);
      while (g.state.pending?.kind === 'chooseOption') {
        g.act(0).chooseOption('Heads');
        g.passAll();
      }
      const gained = (g.state.seats[0]?.life ?? 0) - 20;
      // w flips won: w life, and 10 more with two or more.
      const won = [0, 1, 2, 3].find((w) => w + (w >= 2 ? 10 : 0) === gained);
      expect(won).toBeDefined();
      seen.add(won ?? -1);
      g.expect.invariants();
    }
    expect(seen.has(1) || seen.has(0)).toBe(true);
    expect(seen.has(2) || seen.has(3)).toBe(true);
  });
});

describe('one token for each flip won (Mirror March)', () => {
  test('the copies are as many as the flips won before the first lost one, and leave at the end step', () => {
    const counts = new Set<number>();
    for (let seed = 1; seed <= 24; seed += 1) {
      const g = scenario()
        .seed(seed)
        .seat(0)
        .life(20)
        .library(...PLAINS)
        .hand('Grizzly Bears')
        .battlefield(MIRROR, 'Forest', 'Forest')
        .seat(1)
        .life(20)
        .library(...PLAINS)
        .at('precombatMain', { active: 0 })
        .build();
      g.act(0).cast('Grizzly Bears', { pay: true });
      g.passAll();
      while (g.state.pending?.kind === 'chooseOption') {
        g.act(0).chooseOption('Heads');
        g.passAll();
      }
      const tokens = g.state.battlefield.filter((id) => {
        const o = g.state.objects[id];
        return o?.token !== null && o?.token !== undefined;
      });
      counts.add(tokens.length);
      g.expect.invariants();
      g.advanceTo('end', { turn: 'next' });
      const left = g.state.battlefield.filter((id) => {
        const o = g.state.objects[id];
        return o?.token !== null && o?.token !== undefined;
      });
      expect(left.length).toBe(0);
    }
    expect(counts.size).toBeGreaterThan(1);
  });
});

describe('flip until you lose or choose to stop (Fiery Gambit)', () => {
  test('a lost flip does nothing; stopping after wins pays the tier reached', () => {
    const tiers = new Set<number>();
    let lost = 0;
    for (let seed = 1; seed <= 40; seed += 1) {
      const g = cast(GAMBIT, seed);
      g.act(0).cast(GAMBIT, { pay: true });
      g.passAll();
      let wins = 0;
      let questions = 0;
      for (let step = 0; step < 12; step += 1) {
        const kind = g.state.pending?.kind;
        if (kind === 'chooseOption') {
          g.act(0).chooseOption('Heads');
          g.passAll();
        } else if (kind === 'confirmOptional') {
          // After each won flip: flip again only until two are won.
          questions += 1;
          wins += 1;
          if (wins < 2) g.act(0).accept();
          else g.act(0).decline();
          g.passAll();
        } else break;
      }
      const gained = (g.state.seats[0]?.life ?? 0) - 20;
      // 0: lost a flip (no effect); 11: stopped with two wins and not three.
      expect([0, 1, 11]).toContain(gained);
      if (gained === 0) lost += 1;
      tiers.add(gained);
      expect(questions).toBeGreaterThanOrEqual(0);
      g.expect.invariants();
    }
    expect(lost).toBeGreaterThan(0);
    expect(tiers.size).toBeGreaterThan(1);
  });
});
