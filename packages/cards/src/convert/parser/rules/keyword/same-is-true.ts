/**
 * "The same is true for fear, first strike, ..." (CR 702): the second sentence of a card that says something of one keyword and then says the same of a list of others. Read once here, for
 * every card that has it: Cairn Wanderer and Soulflayer ("... has flying. The same is true for ..."), and the cards that share the wording (Majestic Myriarch, Kathril, Aspect Warper,
 * Selective Adaptation) reuse `sameIsTrueFor`.
 *
 * The words are the keyword families Oracle text lists this way (flying, ..., landwalk, protection): a family is a kind of keyword, not one ability, so "landwalk" stands for the landwalk
 * a card has (swampwalk, ...) and "protection" for the protection it has (protection from red, ...), which the effect reads from the cards (CR 702.14e, 702.16). `FAMILY_KINDS` maps each
 * word to the engine's keyword kind.
 */
import type { Keyword } from '@commander-arena/engine';
import { fail, type Parser, pattern } from '../../combinators';
import { BOUNDARY } from '../noun/phrases';
import { keywordWordsOf } from './list';

/** The family words, in Oracle spelling, and the engine's keyword kind each stands for. */
export const FAMILY_KINDS: Readonly<Record<string, Keyword['kind']>> = {
  flying: 'flying',
  fear: 'fear',
  'first strike': 'firstStrike',
  'double strike': 'doubleStrike',
  deathtouch: 'deathtouch',
  haste: 'haste',
  hexproof: 'hexproof',
  indestructible: 'indestructible',
  landwalk: 'landwalk',
  lifelink: 'lifelink',
  menace: 'menace',
  protection: 'protection',
  reach: 'reach',
  shroud: 'shroud',
  trample: 'trample',
  vigilance: 'vigilance',
};

/** One family word, lowercase, as written ("first strike"). */
export const FAMILY_WORD: Parser<string> = (ctx, pos) => {
  for (const word of Object.keys(FAMILY_KINDS)) {
    const r = pattern(new RegExp(`${word.replace(' ', '\\s+')}${BOUNDARY}`, 'iu'))(ctx, pos);
    if (r.ok) return { ok: true, value: word, pos: r.pos };
  }
  return fail(ctx, pos);
};

/** A list of family words the way Oracle text writes it ("A and B", "A, B, and C"), none twice. */
export const FAMILY_WORDS: Parser<string[]> = keywordWordsOf(FAMILY_WORD);

/**
 * The sentence "The same is true for A, B, and C." as it follows the first sentence, which ends at the period before it: the family words it names, each one once and none of the
 * `first` keyword the first sentence is about (it would say the same of it twice). The words of the sentence only, without the period that ends it (which must follow: a list that stops early at a word that is not a family is not read).
 */
export function sameIsTrueFor(first: string): Parser<string[]> {
  const sentence = pattern(/\.\s+the same is true for /iu);
  return (ctx, pos) => {
    const lead = sentence(ctx, pos);
    if (!lead.ok) return lead;
    const list = FAMILY_WORDS(ctx, lead.pos);
    if (!list.ok) return list;
    if (list.value.includes(first)) return fail(ctx, list.pos);
    // The list is the whole sentence: a word that is not a family, or a list that is not in the shape of Oracle text, ends it early and is not read.
    const ends = pattern(/(?=\.)/u)(ctx, list.pos);
    return ends.ok ? list : fail(ctx, list.pos);
  };
}

/**
 * The sentence "Repeat this process for A, B, and C." as it follows the sentence about the first keyword (Kathril, Aspect Warper): the same list as `sameIsTrueFor`, with the other opening.
 * The words of the sentence only, none of them `first`, ending before the period (or at the end of the text).
 */
export function repeatProcessFor(first: string): Parser<string[]> {
  const sentence = pattern(/\.\s+repeat this process for /iu);
  return (ctx, pos) => {
    const lead = sentence(ctx, pos);
    if (!lead.ok) return lead;
    const list = FAMILY_WORDS(ctx, lead.pos);
    if (!list.ok) return list;
    if (list.value.includes(first)) return fail(ctx, list.pos);
    // The text of an effect may end here, without the period that closed the sentence.
    const ends = pattern(/(?=\.|$)/u)(ctx, list.pos);
    return ends.ok ? list : fail(ctx, list.pos);
  };
}

/** The keyword kinds of `names` (family words), in order. */
export function kindsOfFamilies(names: readonly string[]): Keyword['kind'][] | null {
  const kinds: Keyword['kind'][] = [];
  for (const name of names) {
    const kind = FAMILY_KINDS[name];
    if (kind === undefined) return null;
    kinds.push(kind);
  }
  return kinds;
}

/** The sentence "The same is true for ..." on its own, as the segmenter keeps it with the sentence before it. */
export const THE_SAME_IS_TRUE_SENTENCE = /^the same is true for [^.]*\.$/i;
