// Final Parting (Lazav deck): "Search your library for two cards. Put one into your hand and the other into your graveyard. Then shuffle." The REAL Oracle text of the golden corpus is
// parsed whole and run through `applyAction` with the scenario DSL (CR 701.23, 701.23d, 701.24).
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

const PARTING = real('Final Parting').definition;

const build = (library: readonly string[]) =>
  scenario()
    .seat(0)
    .library(...library)
    .define(PARTING)
    .hand(PARTING.name)
    .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp')
    .seat(1)
    .library('Forest', 'Forest', 'Forest')
    .at('precombatMain')
    .build();

type Game = ReturnType<typeof build>;

const count = (g: Game, zone: 'hand' | 'graveyard', name: string) =>
  zone === 'hand'
    ? (g.view(0).seats[0]?.hand ?? []).filter((o) => o.name === name).length
    : (g.view(0).seats[0]?.graveyard ?? []).filter((o) => o.name === name).length;

describe('Final Parting, whole', () => {
  test('the real card is supported', () => {
    const imported = real('Final Parting');
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.reasons).toEqual([]);
    expect(imported.support.status).toBe('supported');
  });
});

describe('Final Parting: two cards, one to the hand and the other to the graveyard', () => {
  test('the first card chosen goes to the hand and the second to the graveyard', () => {
    const g = build(['Forest', 'Mountain', 'Island', 'Plains']);
    g.act(0).cast(PARTING.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards('Mountain', 'Island');
    expect(count(g, 'hand', 'Mountain')).toBe(1);
    expect(count(g, 'graveyard', 'Island')).toBe(1);
    expect(count(g, 'hand', 'Island')).toBe(0);
    g.expect.librarySize(0, 2);
  });

  test('the order of the choice is the choice of which goes where', () => {
    const g = build(['Forest', 'Mountain', 'Island', 'Plains']);
    g.act(0).cast(PARTING.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards('Island', 'Mountain');
    expect(count(g, 'hand', 'Island')).toBe(1);
    expect(count(g, 'graveyard', 'Mountain')).toBe(1);
  });

  test('exactly two cards must be found: fewer is not accepted', () => {
    const g = build(['Forest', 'Mountain', 'Island']);
    g.act(0).cast(PARTING.name, { pay: true });
    g.passAll();
    // CR 701.23d: "two cards" with no quality is found in full.
    expect(() => g.act(0).chooseCards('Mountain')).toThrow();
  });

  test('a library of one card: that card goes to the first place, the hand', () => {
    const g = build(['Mountain']);
    g.act(0).cast(PARTING.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards('Mountain');
    expect(count(g, 'hand', 'Mountain')).toBe(1);
    g.expect.librarySize(0, 0);
    expect(g.view(0).seats[0]?.graveyard.filter((o) => o.name === 'Mountain')).toHaveLength(0);
  });

  test('an empty library: the search finds nothing and the spell still resolves', () => {
    const g = build([]);
    g.act(0).cast(PARTING.name, { pay: true });
    g.passAll();
    g.expect.librarySize(0, 0);
    expect(count(g, 'graveyard', PARTING.name)).toBe(1);
  });

  test('the library is shuffled after the cards are put', () => {
    const g = build(['Forest', 'Mountain', 'Island', 'Plains']);
    g.act(0).cast(PARTING.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards('Mountain', 'Island');
    g.expect.eventLog([{ kind: 'librarySearched' }, { kind: 'libraryShuffled' }]);
  });
});
