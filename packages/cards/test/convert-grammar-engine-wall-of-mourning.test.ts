// Wall of Mourning (Midnight Hunt Commander): "exile a card from the top of your library face down for each opponent you have" and the coven end step ability that puts a card exiled
// with it into its owner's hand (CR 406.3, 607.2a, 102.2, 701.13). The REAL Oracle text of the golden corpus goes through the grammar with no override and is played through applyAction.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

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

const WALL = 'Wall of Mourning';
const LIBRARY = ['Island', 'Forest', 'Swamp', 'Mountain', 'Plains', 'Island', 'Forest', 'Swamp'];

function table(seats: 2 | 3 | 4, extra: readonly string[] = [], seed = 1) {
  const wall = real(WALL);
  let b = scenario({ seats })
    .seed(seed)
    .define(wall)
    .seat(0)
    .library(...LIBRARY)
    .hand(WALL)
    .battlefield('Plains', { count: 2 });
  for (const name of extra) b = b.battlefield(name);
  for (let s = 1; s < seats; s += 1) b = b.seat(s).library(...LIBRARY);
  return b.at('precombatMain', { active: 0 }).build();
}

describe('Wall of Mourning: exile a card face down for each opponent you have', () => {
  test('the card is valid', () => {
    expect(validateCard(real(WALL))).toEqual([]);
  });

  test.each([
    [2, 1],
    [3, 2],
    [4, 3],
  ] as const)('with %i seats the top %i cards of your library are exiled face down', (seats, n) => {
    const g = table(seats);
    g.act(0).cast(WALL).pay();
    g.passAll();
    const exiled = Object.values(g.state.objects).filter((o) => o.zone === 'exile');
    expect(exiled).toHaveLength(n);
    // CR 406.3: face down, and nobody (not even the controller) may look at them (2021-09-24 ruling).
    for (const o of exiled) {
      expect(o.exiledFaceDown).toBe(true);
      expect(o.lookers ?? []).toEqual([]);
      expect(o.hideaway).toBeUndefined();
    }
    for (const o of exiled) expect(o.owner).toBe(0);
    expect(
      Object.values(g.state.objects).filter((o) => o.zone === 'library' && o.owner === 0),
    ).toHaveLength(LIBRARY.length - n);
    g.expect.invariants();
  });
});

describe('Wall of Mourning: coven puts a card exiled with it into its owner hand', () => {
  test('with three different powers at the end step one exiled card returns to hand; the others stay', () => {
    const g = table(3, ['Llanowar Elves', 'Grizzly Bears']);
    g.act(0).cast(WALL).pay();
    g.passAll();
    const inExile = () => Object.values(g.state.objects).filter((o) => o.zone === 'exile');
    expect(inExile()).toHaveLength(2);
    g.advanceTo('end');
    g.passAll();
    expect(inExile()).toHaveLength(1);
    g.expect.invariants();
  });

  test('without coven (two creatures with the same power) nothing returns', () => {
    const g = table(2, ['Llanowar Elves', 'Typhoid Rats']);
    g.act(0).cast(WALL).pay();
    g.passAll();
    g.advanceTo('end');
    g.passAll();
    expect(Object.values(g.state.objects).filter((o) => o.zone === 'exile')).toHaveLength(1);
  });

  test('the card is picked at random, not chosen (2021-09-24 ruling)', () => {
    const picked = new Set<unknown>();
    for (let seed = 1; seed <= 12; seed += 1) {
      const g = table(4, ['Llanowar Elves', 'Grizzly Bears'], seed);
      g.act(0).cast(WALL).pay();
      g.passAll();
      const before = Object.values(g.state.objects)
        .filter((o) => o.zone === 'exile')
        .map((o) => o.card);
      g.advanceTo('end');
      g.passAll();
      for (const o of Object.values(g.state.objects)) {
        if (o.card !== null && before.includes(o.card) && o.zone === 'hand') picked.add(o.card);
      }
    }
    expect(picked.size).toBeGreaterThan(1);
  });
});

describe('the wording is read only as the Oracle text has it', () => {
  test.each([
    'When ~ enters, exile a card from the top of your library for each opponent you have.',
    'When ~ enters, exile a card from the top of your library face down.',
    'At the beginning of your end step, if you control three or more creatures with different powers, put two cards exiled with ~ into its owner’s hand.',
  ])('"%s" is not read', (text) => {
    expect(dropped(text).text).toBe(text);
  });
});
