/**
 * Noun rule of the Aura of Courage deck (issue 182, Song of Inspiration): "those cards" (CR 608.2c: the cards an earlier instruction of the text named; CR 601.2c: here the targets of the
 * spell).
 */
import { pattern } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, node } from '../registry';
import { BOUNDARY } from './phrases';

/**
 * `noun.those-cards`: "those cards" (CR 608.2c, 601.2c). The binding pass makes it the most recent plural object noun, as it does for "them" (`noun.them`). Only the verbs that name
 * `noun.those-cards` in their operands read it. Not read: "those card", "those creatures", "these cards", "those cardinals", "that card".
 */
export const NOUN_THOSE_CARDS = defineRule<IrNoun>({
  id: 'noun.those-cards',
  family: 'noun',
  leading: ['those'],
  cites: ['CR 608.2c (Resolving Spells and Abilities)', 'CR 601.2c (Casting Spells)'],
  examples: ['those cards', 'Those cards'],
  rejects: ['those card', 'those creatures', 'these cards', 'those cardinals', 'that card'],
  parse: node<RegExpExecArray, IrNoun>(
    'noun.those-cards',
    pattern(new RegExp(`those cards${BOUNDARY}`, 'iu')),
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

export const THOSE_CARDS_NOUN_RULES = [NOUN_THOSE_CARDS];
