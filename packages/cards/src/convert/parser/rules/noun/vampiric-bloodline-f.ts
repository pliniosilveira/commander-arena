/**
 * Noun rules of group F of the Vampiric Bloodline deck: "them" (Sinister Waltz: "Choose three target creature cards in your graveyard. Return two of them at random to the
 * battlefield and put the other on the bottom of your library.").
 */
import { pattern } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, node } from '../registry';
import { BOUNDARY } from './phrases';

/**
 * `noun.them`: "them" (CR 608.2c: the objects an earlier instruction of the text named; CR 601.2c: here the targets of the spell). The binding pass makes it the most recent plural
 * object noun, as it does for "each of them" (`noun.each-of-them`); with no such noun it is an unbound reference. Only the verbs that name `noun.them` in their operands read it. Not
 * read: "they", "the", "themselves", "then".
 */
export const NOUN_THEM = defineRule<IrNoun>({
  id: 'noun.them',
  family: 'noun',
  leading: ['them'],
  cites: ['CR 608.2c (Resolving Spells and Abilities)', 'CR 601.2c (Casting Spells)'],
  examples: ['them', 'Them'],
  rejects: ['they', 'the', 'themselves', 'then', 'it', 'each of them'],
  parse: node<RegExpExecArray, IrNoun>(
    'noun.them',
    pattern(new RegExp(`them${BOUNDARY}`, 'iu')),
    (m) => ({
      kind: 'noun',
      det: 'anaphor',
      filter: { raw: m[0] },
      upTo: false,
      plural: true,
      other: false,
    }),
  ),
});

export const VAMPIRIC_BLOODLINE_F_NOUN_RULES = [NOUN_THEM];
