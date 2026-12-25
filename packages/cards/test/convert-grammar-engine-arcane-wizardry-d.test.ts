// Arcane Wizardry, group D: Magus of the Abyss, Magus of the Mind and Taigam, Sidisi's Hand. The REAL Oracle text (the corpus's golden.jsonl) goes through the grammar with no
// override; the nodes it writes are the ones the engine scenarios of scenario-arcane-wizardry-d.test.ts play with SYNTHETIC cards. Cards named SYNTHETIC are not real.
import { readFileSync } from 'node:fs';
import { type CardDefinition, syntheticCard, validateCard } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card of the golden corpus, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const abilitiesOf = (card: CardDefinition) => card.faces[0]?.abilities;

describe('the real cards read as the scenarios play them', () => {
  test('Magus of the Abyss (CR 603.3d)', () => {
    expect(abilitiesOf(real('Magus of the Abyss'))).toEqual(
      abilitiesOf(syntheticCard('SYNTHETIC Upkeep Maw')),
    );
  });

  test('Magus of the Mind (CR 601.2i, 611.2a)', () => {
    expect(abilitiesOf(real('Magus of the Mind'))).toEqual(
      abilitiesOf(syntheticCard('SYNTHETIC Mind Spiller')),
    );
  });

  test('Taigam, Sidisi’s Hand (CR 107.3a)', () => {
    expect(abilitiesOf(real("Taigam, Sidisi's Hand"))?.at(-1)).toEqual(
      abilitiesOf(syntheticCard('SYNTHETIC Grave Shrinker'))?.[0],
    );
  });
});
