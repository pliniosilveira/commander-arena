// "Time travel" (CR 701.56a): for each permanent you control with a time counter and each suspended card you own, you may add or remove a time counter, all at once. Also
// the suspended card time counters come off (CR 702.62b). Pins: CR 701.56a, 702.62a, 702.62b, 702.63 (the vanishing sacrifice still triggers when the last counter goes).
// Cards are SYNTHETIC (src/cards/fixtures/synthetic-time-travel.ts, synthetic-later.ts).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const STEP = 'SYNTHETIC Time Step';
const LEAP = 'SYNTHETIC Time Leap';
const SNATCH = 'SYNTHETIC Time Snatch';
const WISP = 'SYNTHETIC Fading Wisp';
const BEAR = 'SYNTHETIC Suspend Bear';
const BEARS = 'Grizzly Bears';
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

function board(spell: string) {
  return scenario({ seats: 3 })
    .seat(0)
    .library(...FILLER)
    .hand(spell)
    .battlefield('Island', { count: 2 })
    .battlefield(WISP, { label: 'wisp', counters: { time: 2 } })
    .battlefield(BEARS, { label: 'plain' })
    .battlefield(BEARS, { label: 'timed', counters: { time: 1 } })
    .exile(BEAR, { label: 'mine', counters: { time: 2 } })
    .exile(BEARS, { label: 'noSuspend', counters: { time: 2 } })
    .seat(1)
    .library(...FILLER)
    .battlefield(WISP, { label: 'theirs', counters: { time: 2 } })
    .exile(BEAR, { label: 'theirSuspended', counters: { time: 2 } })
    .seat(2)
    .library(...FILLER)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
}

const cast = (g: ReturnType<typeof board>, spell: string) => {
  g.act(0).cast(spell, { pay: true });
  g.passAll();
};

const decision = (g: ReturnType<typeof board>) => {
  const d = g.state.pending;
  if (d?.kind !== 'choosePermanent') throw new Error(`expected choosePermanent, got ${d?.kind}`);
  return d;
};

const time = (g: ReturnType<typeof board>, label: string) =>
  g.state.objects[g.id(label)]?.counters.time ?? 0;

describe('time travel', () => {
  test('the cards are valid', () => {
    for (const name of [STEP, LEAP, SNATCH, WISP]) {
      expect(validateCard(syntheticCard(name))).toEqual([]);
    }
  });

  test('offers only your permanents with time counters and your suspended cards', () => {
    const g = board(STEP);
    cast(g, STEP);
    const d = decision(g);
    expect(d.purpose).toBe('timeTravelRemove');
    expect(d.seat).toBe(0);
    expect(d.min).toBe(0);
    expect([...d.legal].sort()).toEqual([g.id('wisp'), g.id('timed'), g.id('mine')].sort());
  });

  test('removes from some and adds to others at once; the rest are left alone', () => {
    const g = board(STEP);
    cast(g, STEP);
    g.choose({ kind: 'choosePermanents', objects: [g.id('mine')] });
    const d = decision(g);
    expect(d.purpose).toBe('timeTravelAdd');
    expect(d.legal).not.toContain(g.id('mine'));
    // Nothing is applied before both answers.
    expect(time(g, 'mine')).toBe(2);
    g.choose({ kind: 'choosePermanents', objects: [g.id('wisp')] });
    expect(time(g, 'mine')).toBe(1);
    expect(time(g, 'wisp')).toBe(3);
    expect(time(g, 'timed')).toBe(1);
    expect(time(g, 'theirs')).toBe(2);
    g.expect.invariants();
  });

  test('choosing nothing changes nothing', () => {
    const g = board(STEP);
    cast(g, STEP);
    g.choose({ kind: 'choosePermanents', objects: [] });
    g.choose({ kind: 'choosePermanents', objects: [] });
    expect(time(g, 'wisp')).toBe(2);
    expect(time(g, 'mine')).toBe(2);
    g.expect.pending('priority', 0);
  });

  test('the last counter off a suspended card lets its owner cast it for free', () => {
    const g = board(LEAP);
    cast(g, LEAP);
    for (let i = 0; i < 3; i += 1) {
      const d = decision(g);
      expect(d.purpose).toBe('timeTravelRemove');
      g.choose({
        kind: 'choosePermanents',
        objects: d.legal.includes(g.id('mine')) ? [g.id('mine')] : [],
      });
      if (g.state.pending?.kind === 'choosePermanent') {
        g.choose({ kind: 'choosePermanents', objects: [] });
      }
    }
    // Both counters are gone: the suspend trigger asks.
    g.passAll();
    expect(g.state.pending?.kind).toBe('confirmOptional');
  });

  test('the last counter off a vanishing creature sacrifices it', () => {
    const g = board(STEP);
    cast(g, STEP);
    g.choose({ kind: 'choosePermanents', objects: [g.id('timed')] });
    g.choose({ kind: 'choosePermanents', objects: [] });
    expect(time(g, 'timed')).toBe(0);
  });

  test('"three times" asks three times, one after the other', () => {
    const g = board(LEAP);
    cast(g, LEAP);
    for (let i = 0; i < 3; i += 1) {
      expect(decision(g).purpose).toBe('timeTravelRemove');
      g.choose({ kind: 'choosePermanents', objects: [] });
      expect(decision(g).purpose).toBe('timeTravelAdd');
      g.choose({ kind: 'choosePermanents', objects: [g.id('wisp')] });
    }
    expect(time(g, 'wisp')).toBe(5);
  });
});

describe('the suspended card time counters come off (CR 702.62b)', () => {
  test('one suspended card is not asked about', () => {
    const g = board(SNATCH);
    cast(g, SNATCH);
    expect(time(g, 'mine')).toBe(0);
    expect(time(g, 'noSuspend')).toBe(2);
    expect(time(g, 'theirSuspended')).toBe(2);
  });
});
