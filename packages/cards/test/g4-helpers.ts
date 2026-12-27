// Real card rows of the golden corpus, imported through the grammar only (no fixture override), for scenario tests that play them.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { expect } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const corpus = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

export function realCard(name: string): CardDefinition {
  const card = corpus.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}
