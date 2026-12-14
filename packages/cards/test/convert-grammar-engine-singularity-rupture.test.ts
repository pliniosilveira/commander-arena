// Singularity Rupture (Lazav deck): "Destroy all creatures, then any number of target players each mill half their library, rounded down." The REAL Oracle text of the golden
// corpus is parsed whole and run through `applyAction` with the scenario DSL (CR 701.17a, 107.1a, 115.1, 601.2c, 608.2b).
// The Scryfall ruling (read for research, not verified here): the targets are optional; when targets were chosen and all are illegal as it resolves, the spell does not resolve.
import { readFileSync } from 'node:fs';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const CORPUS = new URL('./fixtures/corpus/golden.jsonl', import.meta.url);
const GOLDEN: readonly GoldenCard[] = parseGolden(readFileSync(CORPUS, 'utf8'));

const real = (name: string) => {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  return importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
};

const RUPTURE = real('Singularity Rupture').definition;
const LANDS = ['Island', 'Island', 'Island', 'Swamp', 'Swamp', 'Swamp', 'Swamp'];
const cards = (n: number) => Array.from({ length: n }, () => 'Plains');

/** Three seats; seat 0 casts the Rupture with a creature of its own and one of seat 1's on the board. */
const build = (libraries: readonly [number, number, number]) =>
  scenario({ seats: 3 })
    .seat(0)
    .library(...cards(libraries[0]))
    .define(RUPTURE)
    .hand(RUPTURE.name)
    .battlefield(...LANDS, 'Grizzly Bears')
    .seat(1)
    .library(...cards(libraries[1]))
    .battlefield('Grizzly Bears')
    .seat(2)
    .library(...cards(libraries[2]))
    .at('precombatMain')
    .build();

type Game = ReturnType<typeof build>;

const size = (g: Game, seat: 0 | 1 | 2) => g.state.seats[seat]?.library.length;
describe('Singularity Rupture, whole', () => {
  test('the real card is supported', () => {
    const imported = real('Singularity Rupture');
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.reasons).toEqual([]);
    expect(imported.support.status).toBe('supported');
  });
});

describe('Singularity Rupture: destroy all creatures, then the chosen players mill half', () => {
  test('each chosen player mills half their library, rounded down (odd sizes)', () => {
    const g = build([9, 7, 5]);
    g.act(0).cast(RUPTURE.name, { targets: [{ player: 1 }, { player: 2 }], pay: true });
    g.passAll();
    expect(size(g, 1)).toBe(4); // 7 -> mills 3
    expect(size(g, 2)).toBe(3); // 5 -> mills 2
    expect(size(g, 0)).toBe(9);
    g.expect.noObject('Grizzly Bears', { zone: 'battlefield' });
  });

  test('the controller may target themself, and mills half of their own library', () => {
    const g = build([9, 7, 5]);
    g.act(0).cast(RUPTURE.name, { targets: [{ player: 0 }], pay: true });
    g.passAll();
    expect(size(g, 0)).toBe(5); // 9 -> mills 4
    expect(size(g, 1)).toBe(7);
  });

  test('a library of one card mills nothing (half of one, rounded down, is 0)', () => {
    const g = build([9, 1, 0]);
    g.act(0).cast(RUPTURE.name, { targets: [{ player: 1 }, { player: 2 }], pay: true });
    g.passAll();
    expect(size(g, 1)).toBe(1);
    expect(size(g, 2)).toBe(0);
    g.expect.noObject('Grizzly Bears', { zone: 'battlefield' });
  });

  test('no target: every creature is still destroyed and nobody mills', () => {
    const g = build([9, 7, 5]);
    g.act(0).cast(RUPTURE.name, { targets: [], pay: true });
    g.passAll();
    g.expect.noObject('Grizzly Bears', { zone: 'battlefield' });
    expect(size(g, 0)).toBe(9);
    expect(size(g, 1)).toBe(7);
    expect(size(g, 2)).toBe(5);
  });

  test('every target illegal as it resolves: the spell does not resolve (CR 608.2b), no creature is destroyed', () => {
    const g = build([9, 7, 5]);
    g.act(0).cast(RUPTURE.name, { targets: [{ player: 1 }], pay: true });
    g.act(0).pass();
    g.act(1).concede();
    g.passAll();
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0, count: 1 });
    expect(size(g, 0)).toBe(9);
    expect(size(g, 2)).toBe(5);
  });

  test('one target legal, one illegal: the spell resolves and the legal player mills', () => {
    const g = build([9, 7, 5]);
    g.act(0).cast(RUPTURE.name, { targets: [{ player: 1 }, { player: 2 }], pay: true });
    g.act(0).pass();
    g.act(1).concede();
    g.passAll();
    expect(size(g, 2)).toBe(3); // 5 -> mills 2
    g.expect.noObject('Grizzly Bears', { zone: 'battlefield' });
  });
});
