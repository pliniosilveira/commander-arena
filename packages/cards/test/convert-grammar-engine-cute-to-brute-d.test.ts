// The From Cute to Brute deck, group D (single-card templates): the real Oracle text of the golden corpus goes through the grammar with no override, and the definition is played in an engine
// scenario through applyAction, so the nodes the parser writes are what the engine runs. Pins, per card, in the describe titles.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const CORPUS = new URL('./fixtures/corpus/golden.jsonl', import.meta.url);
const GOLDEN: readonly GoldenCard[] = parseGolden(readFileSync(CORPUS, 'utf8'));

/** The card of the golden corpus, through the real parser with no override, required to be fully supported. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`no golden card named ${name}`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const LIBRARY = Array.from({ length: 12 }, () => 'Island');

const MAP = real('Treasure Map // Treasure Cove');

describe('Treasure Map // Treasure Cove: the third landmark counter transforms it (CR 701.27, 122.1)', () => {
  const board = (landmarks: number) =>
    scenario()
      .define(MAP)
      .seat(0)
      .library('Swamp', { label: 'top' })
      .library(...LIBRARY)
      .battlefield(MAP.name, { counters: { landmark: landmarks }, label: 'map' })
      .battlefield('Forest', { count: 2 })
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();

  test('the first counter only scries and counts: nothing else happens', () => {
    const g = board(0);
    g.act(0).activate('map', { pay: true });
    g.passAll();
    // "Scry 1" asks where the top card goes (CR 701.22a) before the rest of the ability is worked out.
    expect(g.state.pending?.kind).toBe('arrangeCards');
    g.act(0).arrange({ top: ['top'] });
    expect(g.object('map').counters.landmark).toBe(1);
    expect(g.object('map').face).toBe(0);
    expect(g.find({ name: 'Treasure', zone: 'battlefield' })).toHaveLength(0);
    g.expect.invariants();
  });

  test('the third counter: the counters come off, it transforms and three Treasures appear', () => {
    const g = board(2);
    g.act(0).activate('map', { pay: true });
    g.passAll();
    // "Scry 1" asks where the top card goes (CR 701.22a) before the rest of the ability is worked out.
    expect(g.state.pending?.kind).toBe('arrangeCards');
    g.act(0).arrange({ top: ['top'] });
    expect(g.object('map').counters.landmark ?? 0).toBe(0);
    expect(g.object('map').face).toBe(1);
    expect(g.find({ name: 'Treasure', zone: 'battlefield' })).toHaveLength(3);
    g.expect.invariants();
  });
});
