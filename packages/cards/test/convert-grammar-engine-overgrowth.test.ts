// Overgrowth: the REAL card of the golden corpus, read through the grammar only and played through applyAction. "Whenever enchanted land is tapped for mana, its controller adds an
// additional {G}{G}." is the triggered mana ability `tappedForMana` of the enchanted land with two fixed mana (CR 106.12, 605.1b, 303.4).
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = cards.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.status, name).toBe('supported');
  expect(imported.support.unparsed, name).toEqual([]);
  return imported.definition;
}

const OVERGROWTH = real('Overgrowth');

describe('Overgrowth', () => {
  test('reads as a triggered mana ability of the land it enchants adding {G}{G}', () => {
    const ast = JSON.stringify(OVERGROWTH.faces[0]?.abilities?.[1]);
    expect(ast).toContain('"by":"tapper"');
    expect(ast).toContain('"mana":["G","G"]');
  });

  test('tapping the enchanted land adds its own mana and {G}{G}', () => {
    const g = scenario()
      .define(OVERGROWTH)
      .seat(0)
      .battlefield('Mountain')
      .battlefield(OVERGROWTH.name, { attachedTo: 'Mountain' })
      .build();
    g.act(0).tapForMana('Mountain');
    g.expect.pool(0, 'RGG');
  });

  test('on an opponent’s land: its controller gets the mana, not the Aura’s controller', () => {
    const g = scenario()
      .define(OVERGROWTH)
      .seat(0)
      .battlefield(OVERGROWTH.name, { attachedTo: 'Forest' })
      .seat(1)
      .battlefield('Forest')
      .at('precombatMain', { active: 1, turn: 2 })
      .build();
    g.act(1).tapForMana('Forest');
    g.expect.pool(1, 'GGG');
    g.expect.pool(0, '');
  });
});
