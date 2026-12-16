// Arcane Maelstrom deck (issue 197), group G13: the REAL Strength of the Tajuru of the golden corpus, read through the grammar only (no override) and played through applyAction at tables of
// three and four seats, so the creatures are spread across opponents, never read for one. Pins: CR 702.33c (Multikicker: the cost is paid any number of times, the kicks counted),
// CR 601.2b-c (the kicks are announced with X, then one creature and one more for each kick are chosen), CR 115.3 (a creature is chosen once for one instance of the word "target"),
// CR 122.6 (counters are put on an object), CR 608.2b (the creatures still legal as it resolves get the counters). The creatures that stand in for the board are real engine fixtures.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parseOnly, spellCard } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const BEARS = 'Grizzly Bears'; // 2/2
const SPIDER = 'Giant Spider'; // 2/4
const ELVES = 'Llanowar Elves'; // 1/1
const BOLT = 'Lightning Bolt';
const LIBRARY = Array.from({ length: 8 }, () => 'Plains');

const tajuru = real('Strength of the Tajuru');

test('Strength of the Tajuru is valid: Multikicker and one slot of creatures counted by the kicks, X counters on each', () => {
  expect(validateCard(tajuru)).toEqual([]);
  const face = tajuru.faces[0];
  expect(face?.abilities).toContainEqual({
    kind: 'keyword',
    keyword: { kind: 'multikicker', cost: [{ kind: 'mana', symbols: ['1'] }] },
  });
  expect(face?.spell).toMatchObject({
    x: true,
    targets: [
      { id: 't1', what: { kind: 'object', filter: { types: ['creature'] } }, countKicks: true },
    ],
    effect: {
      kind: 'addCounters',
      counter: '+1/+1',
      count: { kind: 'x' },
      objects: { kind: 'target', id: 't1' },
    },
  });
});

describe('the wording is read only as the card says it', () => {
  const read = (text: string, type: 'Instant' | 'Sorcery' = 'Instant') =>
    parseOnly(
      spellCard('SYNTHETIC Kick Reader', `Multikicker {1}\n${text}`, {
        type,
        manaCost: '{X}{G}{G}',
      }),
    ).support.status;
  const SAME =
    'Choose target creature, then choose another target creature for each time ~ was kicked. Put X +1/+1 counters on each of them.';
  const named = (text: string) => text.replace(/~/g, 'SYNTHETIC Kick Reader');

  test('a spell with the wording and a multikicker is read', () => {
    expect(read(named(SAME))).toBe('supported');
    expect(read(named(SAME.replace('X +1/+1 counters', 'two +1/+1 counters')), 'Sorcery')).toBe(
      'supported',
    );
  });

  test.each([
    ['a permanent instead of a creature', SAME.replace(/creature/g, 'permanent')],
    ['a creature you control', SAME.replace(/creature/g, 'creature you control')],
    ['no kicks', SAME.replace(' for each time ~ was kicked', '')],
    ['one of them', SAME.replace('each of them', 'one of them')],
    ['counters of no kind', SAME.replace('+1/+1 counters', 'counters')],
    [
      'any target',
      SAME.replace(/target creature/g, 'any target').replace('another any', 'another'),
    ],
  ])('not read: %s', (_name, text) => {
    expect(read(named(text))).not.toBe('supported');
  });

  test('without a multikicker the kicks are no number: the card is not supported', () => {
    const card = spellCard('SYNTHETIC Kick Reader', named(SAME), { manaCost: '{X}{G}{G}' });
    expect(parseOnly(card).support.status).not.toBe('supported');
  });
});

describe.each([3, 4])('Strength of the Tajuru at a table of %i seats', (seats) => {
  /** Seat 0 holds the spell and nine Forests; every other seat has creatures; seat 1 holds a Bolt. */
  const board = () => {
    const g = scenario({ seats })
      .define(tajuru)
      .seat(0)
      .library(...LIBRARY)
      .hand(tajuru.name)
      .battlefield('Forest', { count: 10 })
      .battlefield(ELVES, { label: 'mine' })
      .seat(1)
      .library(...LIBRARY)
      .hand(BOLT)
      .battlefield('Mountain')
      .battlefield(SPIDER, { label: 'a1' })
      .battlefield(ELVES, { label: 'a2' })
      .seat(2)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'b1' });
    return (
      seats === 4
        ? g
            .seat(3)
            .library(...LIBRARY)
            .battlefield(BEARS, { label: 'c1' })
        : g
    )
      .at('precombatMain', { active: 0 })
      .build();
  };

  test('kicked 0 times: one creature, X counters on it, {X}{G}{G}', () => {
    const g = board();
    g.act(0).cast(tajuru.name, { kicks: 0, x: 3, targets: ['a1'], pay: true });
    expect(g.state.stack).toHaveLength(1);
    g.passAll();
    g.expect.counters('a1', { '+1/+1': 3 });
    g.expect.pt('a1', 5, 7);
    g.expect.counters('a2', {});
    g.expect.counters('b1', {});
    g.expect.invariants();
  });

  test('kicked once: two different creatures, across two opponents, each gets X counters', () => {
    const g = board();
    g.act(0).cast(tajuru.name, { kicks: 1, x: 2, targets: ['a1', 'b1'], pay: true });
    expect(g.object({ name: tajuru.name, zone: 'stack' }).stack).toMatchObject({ kicks: 1, x: 2 });
    g.passAll();
    g.expect.counters('a1', { '+1/+1': 2 });
    g.expect.counters('b1', { '+1/+1': 2 });
    g.expect.counters('a2', {});
    g.expect.counters('mine', {});
    g.expect.invariants();
  });

  test('kicked twice: three different creatures, an own one among them, {X}{G}{G} and {1} twice', () => {
    const g = board();
    g.act(0).cast(tajuru.name, { kicks: 2, x: 1, targets: ['a1', 'b1', 'mine'], pay: true });
    g.passAll();
    for (const c of ['a1', 'b1', 'mine']) g.expect.counters(c, { '+1/+1': 1 });
    g.expect.counters('a2', {});
    g.expect.invariants();
  });

  test('X = 0 puts nothing, and the spell still resolves', () => {
    const g = board();
    g.act(0).cast(tajuru.name, { kicks: 1, x: 0, targets: ['a1', 'b1'], pay: true });
    g.passAll();
    g.expect.counters('a1', {});
    g.expect.counters('b1', {});
    g.expect.stack([]);
  });

  test('the engine asks for exactly one creature plus one for each kick, creatures only', () => {
    for (const kicks of [0, 1, 2]) {
      const g = board();
      g.act(0).cast(tajuru.name, { kicks, x: 1 });
      const d = g.state.pending;
      if (d?.kind !== 'targets') throw new Error(`expected targets, got ${d?.kind}`);
      expect(d.specs[0], `kicks ${kicks}`).toMatchObject({ min: kicks + 1, max: kicks + 1 });
      // The creatures of every seat, and no player.
      expect(d.specs[0]?.legal, `kicks ${kicks}`).toHaveLength(seats === 4 ? 5 : 4);
    }
  });

  test('a creature twice, one too few or one too many, or a player, is refused (CR 115.3)', () => {
    const g = board();
    const cast = (...targets: string[]) =>
      g.act(0).cast(tajuru.name, { kicks: 1, x: 1, targets, pay: true });
    expect(() => cast('a1', 'a1')).toThrow();
    expect(() => cast('a1')).toThrow();
    expect(() => cast('a1', 'a2', 'b1')).toThrow();
    expect(() =>
      g.act(0).cast(tajuru.name, { kicks: 1, x: 1, targets: ['a1', { player: 1 }], pay: true }),
    ).toThrow();
  });

  test('a creature gone as it resolves is skipped, the others still get the counters (CR 608.2b)', () => {
    const g = board();
    g.act(0).cast(tajuru.name, { kicks: 2, x: 2, targets: ['a2', 'b1', 'a1'], pay: true });
    g.pass(0);
    g.act(1).cast(BOLT, { targets: ['a2'], pay: true });
    g.passAll();
    g.expect.zone(ELVES, 'graveyard', { seat: 1 });
    g.expect.counters('a1', { '+1/+1': 2 });
    g.expect.counters('b1', { '+1/+1': 2 });
    g.expect.invariants();
  });

  test('when every creature is gone the spell does nothing and does not fizzle badly', () => {
    const g = board();
    g.act(0).cast(tajuru.name, { kicks: 0, x: 2, targets: ['a2'], pay: true });
    g.pass(0);
    g.act(1).cast(BOLT, { targets: ['a2'], pay: true });
    g.passAll();
    g.expect.zone(ELVES, 'graveyard', { seat: 1 });
    g.expect.zone(tajuru.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });
});
