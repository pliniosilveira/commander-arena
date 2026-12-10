/**
 * The pronoun "it" as a noun (CR 109.1: an object is whatever the words refer to). It says nothing
 * about the object: the binding pass decides what it refers to (`ir/bind.ts`: the most recent
 * single object noun; in a triggered ability about `~` alone, `~`), and nothing is guessed, so an
 * "it" with no antecedent is an `unboundReference`. Only the verbs that name `noun.it` in their
 * operands read it: a pump, a keyword gain, counters and a token copy. "That creature" is not read.
 */
import { pattern } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, node } from '../registry';
import { BOUNDARY } from './phrases';

/**
 * `noun.it`: "it" (never "its" or "item"), and, since stage P30, "her" and "him" for a card the text names by a person's
 * pronoun ("you may put her into her owner's library", CR 109.1: the words refer to the same object whatever the pronoun).
 */
export const NOUN_IT = defineRule<IrNoun>({
  id: 'noun.it',
  family: 'noun',
  leading: ['it', 'her', 'him'],
  cites: ['CR 109.1 (Objects)'],
  examples: ['it', 'It', 'her', 'him'],
  rejects: ['its', 'item', 'that creature', 'them', 'itself', 'hers', 'himself', 'herd'],
  parse: node<RegExpExecArray, IrNoun>(
    'noun.it',
    pattern(new RegExp(`(?:it|her|him)${BOUNDARY}`, 'iu')),
    (m) => ({
      kind: 'noun',
      det: 'anaphor',
      filter: { raw: m[0] },
      upTo: false,
      plural: false,
      other: false,
    }),
  ),
});

/**
 * `noun.he`: "he" and "she" (CR 109.1) as the subject of a sentence that says what a permanent the text named gains ("Whenever ~ attacks, put a +1/+1 counter on him. He gains indestructible
 * until end of turn", Hercules): the same object "it" and "him" say, bound by the same pass. Only a gain reads it (`GAIN_SUBJECTS`). Not read: "her", "him" (`noun.it`), "they", "hers", "heal".
 */
export const NOUN_HE = defineRule<IrNoun>({
  id: 'noun.he',
  family: 'noun',
  leading: ['he', 'she'],
  cites: ['CR 109.1 (Objects)'],
  examples: ['he', 'He', 'she', 'She'],
  rejects: ['her', 'him', 'they', 'hers', 'heal', 'hello', 'she’s', 'he’s'],
  parse: node<RegExpExecArray, IrNoun>(
    'noun.he',
    pattern(new RegExp(`(?:he|she)${BOUNDARY}(?!['’])`, 'iu')),
    (m) => ({
      kind: 'noun',
      det: 'anaphor',
      filter: { raw: m[0] },
      upTo: false,
      plural: false,
      other: false,
    }),
  ),
});

/**
 * `noun.that-token`: "that token" (stage P49, D-206, CR 111.2, 400.7j): the one token the instruction before made ("Create a 3/3 token. Then if ...,
 * put two +1/+1 counters on that token", "That token gains haste until end of turn"). The binding pass makes it the token of the sentence before and
 * nothing else (`Antecedent.token`); with no such token it is an unbound reference. "That tokens" and "that token's controller" are not read.
 */
export const NOUN_THAT_TOKEN = defineRule<IrNoun>({
  id: 'noun.that-token',
  family: 'noun',
  leading: ['that'],
  cites: ['CR 111.2 (Tokens)', 'CR 400.7 (General)'],
  examples: ['that token', 'That token'],
  rejects: ['that', 'that tokens', "that token's controller", 'that creature', 'those tokens'],
  parse: node<RegExpExecArray, IrNoun>(
    'noun.that-token',
    pattern(new RegExp(`that token${BOUNDARY}(?!['’])`, 'iu')),
    (m) => ({
      kind: 'noun',
      det: 'anaphor',
      filter: { raw: m[0] },
      upTo: false,
      plural: false,
      other: false,
    }),
  ),
});

/**
 * `noun.the-token`: "the token" (CR 111.2, 400.7j), the subject of a keyword grant that says "The token gains haste until end of turn" after the instruction that made one token: the same
 * token "that token" names, and bound by the same pass (its `raw` is "that token"). Only a gain reads it (`GAIN_SUBJECTS`). "The tokens", "the token's controller" and "the token created
 * this way" (`effect.grant-keyword-to-made`'s own words) are not read.
 */
export const NOUN_THE_TOKEN = defineRule<IrNoun>({
  id: 'noun.the-token',
  family: 'noun',
  leading: ['the'],
  cites: ['CR 111.2 (Tokens)', 'CR 400.7 (General)'],
  examples: ['the token', 'The token'],
  rejects: [
    'the',
    'the tokens',
    "the token's controller",
    'the token created this way',
    'the creature',
    'that token',
  ],
  parse: node<RegExpExecArray, IrNoun>(
    'noun.the-token',
    pattern(new RegExp(`the token${BOUNDARY}(?!['’])(?! created)`, 'iu')),
    () => ({
      kind: 'noun',
      det: 'anaphor',
      filter: { raw: 'that token' },
      upTo: false,
      plural: false,
      other: false,
    }),
  ),
});

/**
 * `noun.each-of-them`: "each of them" (stage P48, D-205, CR 608.2c, 109.1), the several objects an earlier noun of the text named ("Tap up to two target creatures.
 * Put a stun counter on each of them."): bound like "them" to the most recent plural object noun, which a target slot of several targets is. Only the verbs
 * that name it in their operands read it (counters); "each of those" and "each of it" are not read.
 */
export const NOUN_EACH_OF_THEM = defineRule<IrNoun>({
  id: 'noun.each-of-them',
  family: 'noun',
  leading: ['each'],
  cites: ['CR 608.2c (Resolving Spells and Abilities)', 'CR 109.1 (Objects)'],
  examples: ['each of them', 'Each of them'],
  rejects: [
    'each of it',
    'each of those',
    'each of the',
    'each of themselves',
    'each creature',
    'them',
  ],
  parse: node<RegExpExecArray, IrNoun>(
    'noun.each-of-them',
    pattern(new RegExp(`each of them${BOUNDARY}`, 'iu')),
    () => ({
      kind: 'noun',
      det: 'anaphor',
      // The binding pass reads these words: the plural antecedent, several tokens included (Assemble the Entmoot). "Each of those creatures" (Unbreakable Formation) is the same group.
      filter: { raw: 'each of them' },
      upTo: false,
      plural: true,
      other: false,
    }),
  ),
});

/**
 * `noun.the-creature-that-attacked`: "the creature that attacked" (Aradesh, the Founder; CR 508.1, 603.2, 109.1): the creature the attack trigger of the text is about, said as "that creature"
 * is (its `raw` is "that creature"), and bound by the same pass. Only a gain reads it (`GAIN_SUBJECTS`). Not read: "the creature that blocked", "the creatures that attacked", "a creature that
 * attacked", "the creature that attacked this turn".
 */
export const NOUN_THE_CREATURE_THAT_ATTACKED = defineRule<IrNoun>({
  id: 'noun.the-creature-that-attacked',
  family: 'noun',
  leading: ['the'],
  cites: ['CR 508.1 (Declare Attackers Step)', 'CR 109.1 (Objects)'],
  examples: ['the creature that attacked', 'The creature that attacked'],
  rejects: [
    'the creature',
    'the creature that blocked',
    'the creatures that attacked',
    'a creature that attacked',
    'the creature that attacked this turn',
    'the creature that attacks',
    'that creature',
  ],
  parse: node<RegExpExecArray, IrNoun>(
    'noun.the-creature-that-attacked',
    pattern(new RegExp(`the creature that attacked${BOUNDARY}(?!['’])(?! this)`, 'iu')),
    () => ({
      kind: 'noun',
      det: 'anaphor',
      filter: { raw: 'that creature' },
      upTo: false,
      plural: false,
      other: false,
    }),
  ),
});
