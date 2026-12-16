// Stumpsquall Hydra (the REAL card of the golden corpus, read through the grammar only): "When this creature enters, distribute X +1/+1 counters among it and any number of
// commanders." The ability does not target, so the controller divides the counters as it resolves, one counter at a time (the engine's `distributeCountersAmong`). Pins CR 122.6
// (counters put on an object), CR 608.2d (the controller chooses the division as the effect is applied; each object chosen receives at least one), CR 107.3m (the X of the spell the
// permanent came from) and CR 903.3 (a commander is a card its owner designated, so a commander of any player). The CR text was not available when this was written: the numbers are
// the ones the engine's own comments already cite for this effect.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((candidate) => candidate.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.status, name).toBe('supported');
  expect(imported.support.unparsed, name).toEqual([]);
  return imported.definition;
}

const HYDRA = real('Stumpsquall Hydra');
const BEAR = parsed('SYNTHETIC Bear', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  power: '2',
  toughness: '2',
});
const RELIC = parsed('SYNTHETIC Relic', 'Artifact', '', { manaCost: '{1}' });
const FILLER = Array.from({ length: 10 }, () => 'Forest');

/** Seat 0 holds the Hydra with lands for X and has a commander bear; seat 1 may have a commander bear; seat 2 exists with three seats. */
const table = (seats: 2 | 3, x: number, theirCommander = false, extra?: CardDefinition) => {
  let b = scenario({ seats })
    .define(HYDRA)
    .define(BEAR)
    .define(RELIC)
    .seat(0)
    .battlefield(BEAR.name, { label: 'mine', commander: true })
    .hand(HYDRA.name)
    .library(...FILLER);
  for (let i = 0; i < 3 + x; i += 1) b = b.battlefield('Forest');
  if (extra !== undefined) b = b.battlefield(extra.name, { label: 'relic', commander: true });
  b = b.seat(1).library(...FILLER);
  if (theirCommander) b = b.battlefield(BEAR.name, { label: 'theirs', commander: true });
  if (seats === 3) b = b.seat(2).library(...FILLER);
  return b.at('precombatMain', { active: 0, turn: 1 }).build();
};

describe('Stumpsquall Hydra (CR 122.6, 608.2d)', () => {
  test('reads as an enters trigger that divides the X of the spell among it and the commanders', () => {
    expect(validateCard(HYDRA)).toEqual([]);
    const trigger = HYDRA.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(trigger).toMatchObject({
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      effect: {
        kind: 'distributeCountersAmong',
        count: { kind: 'enteredX' },
        counter: '+1/+1',
        among: { kind: 'each', filter: { commander: true }, plus: { kind: 'this' } },
      },
    });
    // No target: the division is chosen as the ability resolves (CR 608.2d), not announced as it is put on the stack (CR 601.2d).
    expect(trigger).not.toHaveProperty('targets');
  });

  test.each([2, 3] as const)(
    '%i seats: X = 3, one counter at a time among the Hydra and a commander',
    (seats) => {
      const g = table(seats, 3);
      g.act(0).cast(HYDRA.name).x(3).pay();
      g.passAll();
      expect(g.state.pending).toMatchObject({
        kind: 'choosePermanent',
        purpose: 'distributeCounters',
        seat: 0,
      });
      g.act(0).choosePermanents('mine');
      g.act(0).choosePermanents('mine');
      g.act(0).choosePermanents(HYDRA.name);
      g.expect.counters('mine', { '+1/+1': 2 });
      g.expect.counters(HYDRA.name, { '+1/+1': 1 });
      g.expect.invariants();
    },
  );

  test('a commander of another player on the battlefield may get counters too (CR 903.3)', () => {
    const g = table(3, 2, true);
    g.act(0).cast(HYDRA.name).x(2).pay();
    g.passAll();
    const asked = g.state.pending;
    expect(asked?.kind).toBe('choosePermanent');
    if (asked?.kind !== 'choosePermanent') return;
    expect(asked.legal).toHaveLength(3);
    g.act(0).choosePermanents('theirs');
    g.act(0).choosePermanents('mine');
    g.expect.counters('theirs', { '+1/+1': 1 });
    g.expect.counters('mine', { '+1/+1': 1 });
    g.expect.counters(HYDRA.name, {});
  });

  test('a commander that is not a creature may get counters; one in the command zone is not offered', () => {
    const g = table(2, 2, false, RELIC);
    g.act(0).cast(HYDRA.name).x(2).pay();
    g.passAll();
    const asked = g.state.pending;
    expect(asked?.kind).toBe('choosePermanent');
    if (asked?.kind !== 'choosePermanent') return;
    // The Hydra, the bear commander and the artifact commander: three objects on the battlefield.
    expect(asked.legal).toHaveLength(3);
    g.act(0).choosePermanents('relic');
    g.act(0).choosePermanents('relic');
    g.expect.counters('relic', { '+1/+1': 2 });
  });

  test('cast for X = 0 puts nothing anywhere and asks nothing', () => {
    const g = table(2, 0);
    g.act(0).cast(HYDRA.name).pay();
    g.passAll();
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.counters('mine', {});
    g.expect.counters(HYDRA.name, {});
  });

  test('alone on the battlefield, all the counters go on it without a question', () => {
    const g = scenario({ seats: 2 })
      .define(HYDRA)
      .seat(0)
      .hand(HYDRA.name)
      .battlefield('Forest', { count: 6 })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(HYDRA.name).x(3).pay();
    g.passAll();
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.counters(HYDRA.name, { '+1/+1': 3 });
  });
});
