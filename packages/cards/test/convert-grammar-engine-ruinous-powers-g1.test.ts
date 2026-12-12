// The Ruinous Powers deck, group 1 (issue 163). "The next noncreature spell you cast this turn has cascade" (Dark Apostle) and "The next creature spell you cast this turn has cascade" (Sloppity Bilepiper), CR 702.85a:
// the REAL Oracle text of the corpus (golden.jsonl) reads as supported, and the effect is the engine's `nextSpellModifier` granting cascade to a spell filter.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { normalizeOracleText } from '../src/convert/parser/normalize';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function abilitiesOf(name: string) {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed).toEqual([]);
  expect(imported.support.status).toBe('supported');
  return JSON.stringify(imported.definition.faces[0]?.abilities);
}

describe('the next spell of a kind has cascade', () => {
  test('Dark Apostle: the next noncreature spell', () => {
    const json = abilitiesOf('Dark Apostle');
    expect(json).toContain('"nextSpellModifier"');
    expect(json).toContain('"grants":"cascade"');
    expect(json).toContain('"notTypes":["creature"]');
  });

  test('Sloppity Bilepiper: the next creature spell', () => {
    const json = abilitiesOf('Sloppity Bilepiper');
    expect(json).toContain('"grants":"cascade"');
    expect(json).toContain('"types":["creature"]');
  });
});

describe('Abaddon the Despoiler: cascade for the cheap spells cast from the hand during your turn', () => {
  test('the real card reads as a conditional grantKeywordToSpells limited by the opponents\' life lost', () => {
    const json = abilitiesOf('Abaddon the Despoiler');
    expect(json).toContain('"grantKeywordToSpells"');
    expect(json).toContain('"condition":{"kind":"yourTurn"}');
    expect(json).toContain('"manaValueAtMost":{"kind":"opponentsLifeLostThisTurn"}');
    expect(json).toContain('"castFromHand":true');
    expect(json).toContain('"keyword":{"kind":"cascade"}');
  });
});

describe('Blood for the Blood God!: a name that ends in "!" closes its own sentence', () => {
  test('the real card reads as supported: the reduction counts creatures that died, the spell exiles itself', () => {
    const json = abilitiesOf('Blood for the Blood God!');
    expect(json).toContain('"costReduction"');
    expect(json).toContain('"diedThisTurn"');
  });

  test('the name as the last words of a line is a sentence of its own; in the middle it is not', () => {
    expect(
      normalizeOracleText('Exile Blood for the Blood God!', {
        name: 'Blood for the Blood God!',
        legendary: false,
      }),
    ).toBe('Exile ~.');
    expect(
      normalizeOracleText('Blood for the Blood God! deals 8 damage to each opponent.', {
        name: 'Blood for the Blood God!',
        legendary: false,
      }),
    ).toBe('~ deals 8 damage to each opponent.');
  });
});

describe('Magnus the Red: a flavor word with the card\'s short name, and a count of creature tokens', () => {
  test('the real card reads as supported: a reduction counted from creature tokens, a Spawn token on combat damage', () => {
    const json = abilitiesOf('Magnus the Red');
    expect(json).toContain('"costReduction"');
    expect(json).toContain('"filter":{"types":["creature"],"token":true,"controller":"you"}');
    expect(json).toContain('"dealsCombatDamage"');
    expect(json).toContain('"subtypes":["Spawn"]');
  });
});
