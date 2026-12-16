// "Distribute N +1/+1 counters among any number of creatures you control" with no target (`distributeCountersAmong`, CR 608.2d, 608.2h, 122.6, 614.1a): the controller chooses
// the amount and the division as the effect resolves, one counter at a time, each object chosen getting at least one; each object's share is one placement. Pins: the count is read
// once as the effect begins (CR 608.2h), a creature that can't have the counters is not offered (CR 122.6), one creature that could take them all gets them with no question,
// a replacement effect of counters applies once to each share (CR 614.1a), and the spell's controller chooses among their own creatures only (CR 109.4) with two, three and four seats.
// Cards are defined here (SYNTHETIC), so the derive digests do not change.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type Effect, type ObjectId, syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { choosePermanentDecision } from './pending-helpers';

const effect = (count: unknown, counter = '+1/+1', among: unknown = MINE): Effect =>
  ({ kind: 'distributeCountersAmong', counter, count, among }) as never;
const MINE = {
  kind: 'each',
  filter: { zone: 'battlefield', types: ['creature'], controller: 'you' },
};

const FOUR = 'SYNTHETIC Spread Four';
const FOUR_CARD = singleFace({
  name: FOUR,
  manaCost: ['1', 'G'],
  types: ['sorcery'],
  colors: ['G'],
  colorIdentity: ['G'],
  oracleText: 'Distribute four +1/+1 counters among any number of creatures you control.',
  spell: { effect: effect(4) },
});
// "Distribute a number of +1/+1 counters equal to the number of creatures you control among any number of creatures you control": the number is read once (CR 608.2h).
const COUNTING = 'SYNTHETIC Spread Count';
const COUNTING_CARD = singleFace({
  name: COUNTING,
  manaCost: ['1', 'G'],
  types: ['sorcery'],
  colors: ['G'],
  colorIdentity: ['G'],
  oracleText:
    'Distribute a number of +1/+1 counters equal to the number of creatures you control among any number of creatures you control.',
  spell: {
    effect: effect({ kind: 'countOf', filter: { types: ['creature'], controller: 'you' } }),
  },
});
const BEARS = 'Grizzly Bears';
const LONE = 'SYNTHETIC Lone Ward'; // this creature can't have +1/+1 counters put on it
const PLUS_ONE = 'SYNTHETIC Growth Scales'; // that many plus one +1/+1 counters on a creature you control
const LIB = Array.from({ length: 10 }, () => 'Forest');

const start = (
  seats: 2 | 3 | 4,
  mine: readonly string[],
  card = FOUR_CARD,
  extra: readonly string[] = [],
) => {
  const b = scenario({ seats })
    .define(card)
    .define(syntheticCard(PLUS_ONE))
    .seat(0)
    .library(...LIB)
    .hand(card.name)
    .battlefield('Forest', 'Forest', ...extra);
  mine.forEach((name, i) => {
    b.battlefield(name, { label: `m${i}` });
  });
  b.seat(1)
    .library(...LIB)
    .battlefield(BEARS, { label: 'theirs' });
  if (seats >= 3)
    b.seat(2)
      .library(...LIB)
      .battlefield(BEARS, { label: 'third' });
  if (seats === 4)
    b.seat(3)
      .library(...LIB)
      .battlefield(BEARS, { label: 'fourth' });
  return b.at('precombatMain', { active: 0, turn: 1 }).build();
};

describe('the cards are valid, and the shapes that are refused', () => {
  test.each([FOUR_CARD, COUNTING_CARD, syntheticCard(PLUS_ONE)])('$name', (card) => {
    expect(validateCard(card)).toEqual([]);
  });

  test('a kind of counter, an amount and a group of objects are needed', () => {
    const spell = (e: Effect) =>
      validateCard(
        singleFace({
          name: 'SYNTHETIC Bad Spread',
          manaCost: ['G'],
          types: ['sorcery'],
          colors: ['G'],
          colorIdentity: ['G'],
          oracleText: 'test',
          spell: { effect: e },
        }),
      );
    expect(spell(effect(2))).toEqual([]);
    expect(spell(effect(2, ''))).not.toEqual([]);
    expect(spell(effect(undefined))).not.toEqual([]);
    expect(spell(effect(2, '+1/+1', { kind: 'this' }))).not.toEqual([]);
  });
});

describe('Distribute counters among any number of untargeted creatures (CR 608.2d)', () => {
  test.each([2, 3, 4] as const)(
    '%i seats: four counters as 3 and 1: asked once for each, only about creatures of the controller',
    (seats) => {
      const g = start(seats, [BEARS, BEARS, BEARS]);
      g.act(0).cast(FOUR, { pay: true });
      g.passAll();
      const mine = ['m0', 'm1', 'm2'].map((l) => g.id(l));
      const d = choosePermanentDecision(g);
      expect(d.purpose).toBe('distributeCounters');
      expect([d.min, d.max, d.seat]).toEqual([1, 1, 0]);
      expect([...d.legal].sort()).toEqual([...mine].sort());
      g.act(0).choose({ kind: 'choosePermanents', objects: [g.id('m0')] });
      g.act(0).choose({ kind: 'choosePermanents', objects: [g.id('m0')] });
      g.act(0).choose({ kind: 'choosePermanents', objects: [g.id('m1')] });
      g.act(0).choose({ kind: 'choosePermanents', objects: [g.id('m0')] });
      g.expect.counters('m0', { '+1/+1': 3 });
      g.expect.counters('m1', { '+1/+1': 1 });
      g.expect.counters('m2', {});
      g.expect.counters('theirs', {});
      g.expect.invariants();
      expect(g.state.pending?.kind).toBe('priority');
    },
  );

  test('one creature that can take them all gets them with no question', () => {
    const g = start(2, [BEARS]);
    g.act(0).cast(FOUR, { pay: true });
    g.passAll();
    g.expect.counters('m0', { '+1/+1': 4 });
    expect(g.state.pending?.kind).toBe('priority');
  });

  test('a creature that cannot have +1/+1 counters is not offered, so the others take them (CR 122.6)', () => {
    const g = start(2, [BEARS, LONE, BEARS]);
    g.act(0).cast(FOUR, { pay: true });
    g.passAll();
    const d = choosePermanentDecision(g);
    expect(d.legal).toHaveLength(2);
    expect(d.legal).not.toContain(g.id('m1') as ObjectId);
    g.act(0).choose({ kind: 'choosePermanents', objects: [g.id('m2')] });
    g.act(0).choose({ kind: 'choosePermanents', objects: [g.id('m2')] });
    g.act(0).choose({ kind: 'choosePermanents', objects: [g.id('m0')] });
    g.act(0).choose({ kind: 'choosePermanents', objects: [g.id('m2')] });
    g.expect.counters('m1', {});
    g.expect.counters('m0', { '+1/+1': 1 });
    g.expect.counters('m2', { '+1/+1': 3 });
  });

  test('no creature that can take them, or none at all: nothing happens', () => {
    const lone = start(2, [LONE]);
    lone.act(0).cast(FOUR, { pay: true });
    lone.passAll();
    lone.expect.counters('m0', {});
    expect(lone.state.pending?.kind).toBe('priority');
    const none = start(2, []);
    none.act(0).cast(FOUR, { pay: true });
    none.passAll();
    expect(none.state.pending?.kind).toBe('priority');
  });

  test('the number is read once as the effect begins: the creatures it counts are the ones there are then (CR 608.2h)', () => {
    const g = start(3, [BEARS, BEARS], COUNTING_CARD);
    g.act(0).cast(COUNTING, { pay: true });
    g.passAll();
    // Two creatures: two counters, however they are given out; nothing is read again as they go on.
    g.act(0).choose({ kind: 'choosePermanents', objects: [g.id('m0')] });
    g.act(0).choose({ kind: 'choosePermanents', objects: [g.id('m1')] });
    g.expect.counters('m0', { '+1/+1': 1 });
    g.expect.counters('m1', { '+1/+1': 1 });
    expect(g.state.pending?.kind).toBe('priority');
  });

  test('a replacement effect of counters applies once to each creature’s share, not to each counter (CR 614.1a)', () => {
    const g = start(2, [BEARS, BEARS], FOUR_CARD, [PLUS_ONE]);
    g.act(0).cast(FOUR, { pay: true });
    g.passAll();
    g.act(0).choose({ kind: 'choosePermanents', objects: [g.id('m0')] });
    g.act(0).choose({ kind: 'choosePermanents', objects: [g.id('m0')] });
    g.act(0).choose({ kind: 'choosePermanents', objects: [g.id('m0')] });
    g.act(0).choose({ kind: 'choosePermanents', objects: [g.id('m1')] });
    // A share of 3 becomes 4 and a share of 1 becomes 2.
    g.expect.counters('m0', { '+1/+1': 4 });
    g.expect.counters('m1', { '+1/+1': 2 });
  });
});
