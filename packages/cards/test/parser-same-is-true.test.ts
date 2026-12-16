// "The same is true for fear, first strike, ..." (rules/keyword/same-is-true.ts): the keyword-list sentence the cards that say something of one keyword and then "the same" of others share
// (Cairn Wanderer, Soulflayer, and later Majestic Myriarch, Kathril, Selective Adaptation; Kathril opens the list with "Repeat this process for"). The words are keyword families: landwalk and protection stand for the variants a card has.
import { describe, expect, test } from 'vitest';
import { createContext } from '../src/convert/parser/combinators';
import {
  FAMILY_KINDS,
  FAMILY_WORDS,
  kindsOfFamilies,
  repeatProcessFor,
  sameIsTrueFor,
  THE_SAME_IS_TRUE_SENTENCE,
} from '../src/convert/parser/rules/keyword/same-is-true';

const read = (first: string, text: string) => sameIsTrueFor(first)(createContext(text), 0);

describe('sameIsTrueFor', () => {
  test('reads the sentence after the period, whatever the case, and stops before its period', () => {
    const text =
      '. The same is true for fear, first strike, double strike, landwalk, protection, and shroud.';
    const r = read('flying', text);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value).toEqual([
      'fear',
      'first strike',
      'double strike',
      'landwalk',
      'protection',
      'shroud',
    ]);
    expect(text.slice(r.pos)).toBe('.');
    expect(read('flying', '. the same is true for haste and reach.').ok).toBe(true);
  });

  test('a list of two is "A and B", a list of one is the word alone', () => {
    const two = read('flying', '. The same is true for haste and menace.');
    expect(two.ok && two.value).toEqual(['haste', 'menace']);
    const one = read('flying', '. The same is true for haste.');
    expect(one.ok && one.value).toEqual(['haste']);
  });

  test.each([
    ['the keyword of the first sentence again', '. The same is true for haste and flying.'],
    ['a keyword twice', '. The same is true for haste, haste, and reach.'],
    ['a word that is not a keyword family', '. The same is true for haste and defender.'],
    ['a list that is not in the shape of Oracle text', '. The same is true for haste reach.'],
    [
      'a comma before the last "and" missing in a list of three',
      '. The same is true for haste, reach and trample.',
    ],
    ['no list', '. The same is true for .'],
    ['another sentence', '. The same is not true for haste.'],
  ])('does not read %s', (_why, text) => {
    expect(read('flying', text).ok).toBe(false);
  });
});

describe('repeatProcessFor', () => {
  const repeat = (first: string, text: string) => repeatProcessFor(first)(createContext(text), 0);

  test('reads "Repeat this process for ..." after the period and stops before its period', () => {
    const text = '. Repeat this process for first strike, double strike, and vigilance. Then more.';
    const r = repeat('flying', text);
    expect(r.ok && r.value).toEqual(['first strike', 'double strike', 'vigilance']);
    expect(r.ok && text.slice(r.pos)).toBe('. Then more.');
    const one = repeat('flying', '. repeat this process for reach.');
    expect(one.ok && one.value).toEqual(['reach']);
  });

  test.each([
    ['the first keyword again', '. Repeat this process for reach and flying.'],
    ['a word that is not a family', '. Repeat this process for reach and defender.'],
    ['no list', '. Repeat this process for .'],
    ['the sentence of "the same is true"', '. The same is true for reach.'],
    ['no period before it', ' Repeat this process for reach.'],
  ])('does not read %s', (_why, text) => {
    expect(repeat('flying', text).ok).toBe(false);
  });
});

describe('the family words', () => {
  test('every word of the four cards is one, and maps to the engine keyword kind', () => {
    const words = [
      'flying',
      'fear',
      'first strike',
      'double strike',
      'deathtouch',
      'haste',
      'hexproof',
      'indestructible',
      'landwalk',
      'lifelink',
      'menace',
      'protection',
      'reach',
      'shroud',
      'trample',
      'vigilance',
    ];
    expect(Object.keys(FAMILY_KINDS).sort()).toEqual([...words].sort());
    expect(kindsOfFamilies(['first strike', 'landwalk', 'protection'])).toEqual([
      'firstStrike',
      'landwalk',
      'protection',
    ]);
    expect(kindsOfFamilies(['defender'])).toBeNull();
  });

  test('a list ends where the sentence goes on, and words are matched whole', () => {
    const r = FAMILY_WORDS(createContext('haste and reach, then draw'), 0);
    expect(r.ok && r.value).toEqual(['haste', 'reach']);
    expect(FAMILY_WORDS(createContext('hastened'), 0).ok).toBe(false);
  });
});

describe('the sentence the segmenter keeps with the sentence before it', () => {
  test('is "The same is true for ..." and nothing else', () => {
    expect(THE_SAME_IS_TRUE_SENTENCE.test('The same is true for fear and haste.')).toBe(true);
    expect(THE_SAME_IS_TRUE_SENTENCE.test('Then the same is true for fear and haste.')).toBe(false);
  });
});
