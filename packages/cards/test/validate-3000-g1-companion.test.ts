// Ranks 2,500 to 3,000, group 1: the companion condition of Lurrus of the Dream-Den (CR 702.139a), its text from the golden corpus. Every deck is SYNTHETIC.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, parseGolden } from '../src/index';
import { companionConditionOf, companionIssues } from '../src/validate/index';
import { card, legend, ONE } from './validate-helpers';

const golden = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
).find((c) => c.name === 'Lurrus of the Dream-Den');
const lurrus = fromGoldenCard(golden as NonNullable<typeof golden>);
const commander = legend('Synthetic Commander', ['W', 'B'], { manaCost: '{W}{B}' });
const check = (...extras: ReturnType<typeof card>[]) =>
  companionIssues({
    companion: lurrus,
    commanders: [commander],
    main: extras.map((c) => ONE(c)),
  }).map((i) => i.code);

describe('Lurrus as a companion', () => {
  test('the condition is read', () => {
    expect(companionConditionOf(lurrus)).toEqual({ kind: 'permanentMaxManaValue', max: 2 });
  });

  test('permanent cards are limited to mana value 2; instants, sorceries and lands are not', () => {
    const bear = { ...card('Synthetic Bear', { typeLine: 'Creature — Bear' }), cmc: 2 };
    const blast = { ...card('Synthetic Blast', { typeLine: 'Sorcery' }), cmc: 7 };
    const land = card('Synthetic Land', { typeLine: 'Land' });
    expect(check(bear, blast, land)).toEqual([]);
    const ogre = { ...card('Synthetic Ogre', { typeLine: 'Creature — Ogre' }), cmc: 3 };
    expect(check(bear, ogre)).toEqual(['companion-condition']);
  });
});
