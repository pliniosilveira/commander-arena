// Biogenic Upgrade and Verdurous Gearhulk (the REAL cards of the golden corpus, read through the grammar only): "Distribute three +1/+1 counters among one, two, or three
// target creatures, then double the number of +1/+1 counters on each of those creatures" and "When this creature enters, distribute four +1/+1 counters among any number of
// target creatures you control". Pins CR 601.2d and 603.3d (the division is announced with the targets, each target gets at least 1), CR 608.2b (a target that became
// illegal gets none, and its share is lost), CR 122.6 (counters put on an object) and CR 701.10 (Double), on two, three and four seats.
import { readFileSync } from 'node:fs';
import type { CardDefinition, ChosenTarget } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function withText(name: string, text: string) {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const [face] = card.faces;
  if (face === undefined) throw new Error(`${name} has no face`);
  return importCard(
    fromGoldenCard({ ...card, faces: [{ ...face, oracleText: text }] }),
    undefined,
    NO_OVERRIDES,
  );
}

function real(name: string): CardDefinition {
  const card = GOLDEN.find((candidate) => candidate.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.status, name).toBe('supported');
  expect(imported.support.unparsed, name).toEqual([]);
  return imported.definition;
}

const UPGRADE = real('Biogenic Upgrade');
const GEARHULK = real('Verdurous Gearhulk');
const BEAR = parsed('SYNTHETIC Bear', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  power: '2',
  toughness: '2',
});
const KILL = parsed('SYNTHETIC Kill', 'Instant', 'Destroy target creature.', { manaCost: '{B}' });
const FILLER = Array.from({ length: 10 }, () => 'Forest');

const table = (seats: 2 | 3 | 4, hand: readonly string[], lands: number) => {
  let b = scenario({ seats })
    .define(UPGRADE)
    .define(GEARHULK)
    .define(BEAR)
    .define(KILL)
    .seat(0)
    .battlefield(BEAR.name, { label: 'a' })
    .battlefield(BEAR.name, { label: 'b' })
    .battlefield(BEAR.name, { label: 'c' })
    .hand(...hand)
    .library(...FILLER);
  for (let i = 0; i < lands; i += 1) b = b.battlefield('Forest');
  b = b
    .seat(1)
    .battlefield(BEAR.name, { label: 'theirs' })
    .battlefield('Swamp')
    .hand(KILL.name)
    .library(...FILLER);
  if (seats >= 3) b = b.seat(2).library(...FILLER);
  if (seats === 4) b = b.seat(3).library(...FILLER);
  return b.at('precombatMain', { active: 0, turn: 1 }).build();
};

describe('Biogenic Upgrade (CR 601.2d, 701.10)', () => {
  test('reads as one to three targets with a division of three, then a doubling of the same kind', () => {
    const face = UPGRADE.faces[0];
    expect(face?.spell?.targets).toMatchObject([
      { id: 't1', min: 1, max: 3, divide: { total: 3 } },
    ]);
    expect(face?.spell?.effect).toMatchObject({
      kind: 'sequence',
      effects: [
        { kind: 'distributeCounters', counter: '+1/+1' },
        { kind: 'doubleCounters', objects: { kind: 'target', id: 't1' }, counter: '+1/+1' },
      ],
    });
  });

  test.each([2, 3, 4] as const)(
    '%i seats: 1 and 2 on two creatures: they end with 2 and 4',
    (seats) => {
      const g = table(seats, [UPGRADE.name], 6);
      g.act(0).cast(UPGRADE.name, { targets: ['a', 'b'], divide: [1, 2], pay: true });
      g.passAll();
      g.expect.counters('a', { '+1/+1': 2 });
      g.expect.counters('b', { '+1/+1': 4 });
      g.expect.counters('c', {});
      g.expect.invariants();
    },
  );

  test('one target takes all three counters, then doubles them to six', () => {
    const g = table(2, [UPGRADE.name], 6);
    g.act(0).cast(UPGRADE.name, { targets: ['a'], divide: [3], pay: true });
    g.passAll();
    g.expect.counters('a', { '+1/+1': 6 });
  });

  test('a creature with counters already doubles them too (it may be an opponent creature)', () => {
    const g = table(2, [UPGRADE.name], 6);
    g.act(0).cast(UPGRADE.name, { targets: ['theirs', 'a', 'b'], divide: [1, 1, 1], pay: true });
    g.passAll();
    g.expect.counters('theirs', { '+1/+1': 2 });
    g.expect.counters('a', { '+1/+1': 2 });
    g.expect.counters('b', { '+1/+1': 2 });
  });

  test('each target must receive at least one counter, and the shares add up to three', () => {
    const g = table(2, [UPGRADE.name], 6);
    g.act(0).cast(UPGRADE.name);
    const choose = (picks: readonly (readonly [string, number])[]) =>
      g.act(0).try.action({
        kind: 'chooseTargets',
        targets: picks.map(
          ([label, share]): ChosenTarget => ({
            kind: 'object',
            id: g.id(label),
            specId: 't1',
            share,
          }),
        ),
      });
    expect(
      choose([
        ['a', 2],
        ['b', 1],
        ['c', 0],
      ]).ok,
    ).toBe(false);
    expect(
      choose([
        ['a', 1],
        ['b', 1],
      ]).ok,
    ).toBe(false);
    expect(
      choose([
        ['a', 1],
        ['b', 1],
        ['c', 1],
        ['theirs', 1],
      ]).ok,
    ).toBe(false);
    expect(choose([]).ok).toBe(false);
    expect(
      choose([
        ['a', 1],
        ['b', 1],
        ['c', 1],
      ]).ok,
    ).toBe(true);
  });

  test('a target that becomes illegal loses its share, which is not given to the others; the others still double', () => {
    const g = table(2, [UPGRADE.name], 6);
    g.act(0).cast(UPGRADE.name, { targets: ['a', 'b'], divide: [1, 2], pay: true });
    // The opponent has the Swamp and kills the second target in response.
    g.act(0).pass();
    g.act(1).cast(KILL.name, { targets: ['b'], pay: true });
    g.passAll();
    g.expect.counters('a', { '+1/+1': 2 });
    g.expect.zone(BEAR.name, 'graveyard', { seat: 0 });
  });
});

describe('Verdurous Gearhulk (CR 603.3d, 601.2d)', () => {
  test('reads as a trigger that divides four counters among any number of creatures you control', () => {
    const ability = GEARHULK.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(ability?.targets).toMatchObject([
      {
        id: 't1',
        what: { kind: 'object', filter: { types: ['creature'], controller: 'you' } },
        divide: { total: 4 },
      },
    ]);
    expect(ability?.effect).toMatchObject({ kind: 'distributeCounters', counter: '+1/+1' });
  });

  const choose = (g: ReturnType<typeof table>, picks: readonly (readonly [string, number])[]) =>
    g.act(0).try.action({
      kind: 'chooseTargets',
      targets: picks.map(
        ([label, share]): ChosenTarget => ({
          kind: 'object',
          id: g.id(label),
          specId: 't1',
          share,
        }),
      ),
    });

  test.each([2, 3, 4] as const)(
    '%i seats: the shares go on the chosen creatures you control',
    (seats) => {
      const g = table(seats, [GEARHULK.name], 5);
      g.act(0).cast(GEARHULK.name, { pay: true });
      g.passAll();
      expect(g.state.pending?.kind).toBe('targets');
      expect(
        choose(g, [
          ['a', 3],
          ['b', 1],
        ]).ok,
      ).toBe(true);
      g.passAll();
      g.expect.counters('a', { '+1/+1': 3 });
      g.expect.counters('b', { '+1/+1': 1 });
      g.expect.counters('c', {});
      g.expect.counters('theirs', {});
      g.expect.invariants();
    },
  );

  test('all four counters on one creature, and the controller may not give a creature they do not control a share', () => {
    const g = table(2, [GEARHULK.name], 5);
    g.act(0).cast(GEARHULK.name, { pay: true });
    g.passAll();
    expect(choose(g, [['theirs', 4]]).ok).toBe(false);
    expect(choose(g, [['a', 5]]).ok).toBe(false);
    expect(choose(g, [['a', 0]]).ok).toBe(false);
    expect(choose(g, [['a', 4]]).ok).toBe(true);
    g.passAll();
    g.expect.counters('a', { '+1/+1': 4 });
  });

  test('it can target itself', () => {
    const g = table(2, [GEARHULK.name], 5);
    g.act(0).cast(GEARHULK.name, { pay: true });
    g.passAll();
    expect(
      choose(g, [
        [GEARHULK.name, 2],
        ['a', 2],
      ]).ok,
    ).toBe(true);
    g.passAll();
    g.expect.counters(GEARHULK.name, { '+1/+1': 2 });
  });
});

describe('the wording stays narrow (SYNTHETIC texts)', () => {
  const unsupported = (text: string) =>
    expect(withText('Biogenic Upgrade', text).support.status).toBe('unsupported');

  test('near misses are not read', () => {
    unsupported(
      'Distribute three +1/+1 counters among one, two, or three target creatures, then double the number of +1/+1 counters on those creatures.',
    );
    unsupported(
      'Distribute three +1/+1 counters among one, two, or three target creatures, then double the number of -1/-1 counters on each of those creatures.',
    );
    // An X is announced only for a spell, never for an ability.
    expect(
      withText(
        'Verdurous Gearhulk',
        'When this creature enters, distribute X +1/+1 counters among any number of target creatures you control.',
      ).support.status,
    ).toBe('unsupported');
  });
});
