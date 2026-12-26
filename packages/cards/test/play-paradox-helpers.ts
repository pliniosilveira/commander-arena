// Helpers of the tests that play the paradox cards of the Doctor Who decks from the golden corpus. The extra cards are SYNTHETIC.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

export function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  if (imported.support.status !== 'supported' || validateCard(imported.definition).length > 0) {
    throw new Error(`${name}: ${JSON.stringify(imported.support.unparsed)}`);
  }
  return imported.definition;
}

export function synthetic(
  name: string,
  over: Partial<CardDefinition['faces'][number]> = {},
): CardDefinition {
  return {
    oracleId: `synthetic-${name}`,
    name,
    layout: 'normal',
    faces: [
      {
        name,
        manaCost: ['1'],
        supertypes: [],
        types: ['creature'],
        subtypes: [],
        colors: [],
        power: 2,
        toughness: 2,
        loyalty: null,
        defense: null,
        oracleText: 'SYNTHETIC',
        abilities: [],
        spell: null,
        ...over,
      },
    ],
    colorIdentity: [],
    support: 'supported',
  };
}
