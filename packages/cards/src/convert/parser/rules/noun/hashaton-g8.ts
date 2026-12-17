/**
 * Noun rules of group 8 of the Hashaton deck (issue 31, D-362): "the chosen cards" (Victimize: "Choose two target creature cards in your graveyard. Sacrifice a creature.
 * If you do, return the chosen cards to the battlefield tapped").
 */
import { pattern } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, node } from '../registry';
import { BOUNDARY } from './phrases';

type Bare = Omit<IrNoun, 'span' | 'rule'>;

/**
 * `noun.the-chosen-cards`: "the chosen cards", "the chosen creature cards" (CR 608.2c: the cards an earlier instruction of the text chose, CR 601.2c: as targets). The binding
 * pass finds the antecedent, the most recent plural noun of the text, as it does for "those cards", and the lowering accepts it only for target cards of a graveyard.
 * The singular "the chosen card" (Spirit-Sister's Call, one target card) is the same noun with `plural` false. Not read: "the chosen" alone, another noun than a card.
 */
export const NOUN_THE_CHOSEN_CARDS = defineRule<IrNoun>({
  id: 'noun.the-chosen-cards',
  family: 'noun',
  leading: ['the'],
  cites: ['CR 608.2c (Resolving Spells and Abilities)', 'CR 601.2c (Casting Spells)'],
  examples: [
    'the chosen cards',
    'the chosen creature cards',
    'The chosen cards',
    'the chosen card',
    'the chosen permanent card',
  ],
  rejects: [
    'the chosen',
    'the chosen creatures',
    'chosen cards',
    'those cards',
    'the chosen cards from your graveyard',
    'the chosen card from your graveyard',
    'the chosen cardinal',
  ],
  parse: node<RegExpExecArray, IrNoun>(
    'noun.the-chosen-cards',
    pattern(new RegExp(`the chosen (?:[\\p{L}-]+ )?cards?${BOUNDARY}`, 'iu')),
    (m): Bare => ({
      kind: 'noun',
      det: 'anaphor',
      filter: { raw: m[0] },
      upTo: false,
      plural: /cards$/iu.test(m[0]),
      other: false,
    }),
  ),
});

/**
 * `noun.the-chosen-creature`: "the chosen creature" (Plasma Caster: "Choose target creature that's blocking equipped creature. Flip a coin. If you win the flip, exile the chosen creature.";
 * CR 608.2c, 601.2c, 115.1): the one creature an earlier "choose target creature" instruction of the text named. Like "it" it says nothing about the object: the binding pass makes it the target
 * of that instruction. Not read: "the chosen creatures", another kind of permanent, "the chosen" alone, "chosen creature".
 */
export const NOUN_THE_CHOSEN_CREATURE = defineRule<IrNoun>({
  id: 'noun.the-chosen-creature',
  family: 'noun',
  leading: ['the'],
  cites: ['CR 608.2c (Resolving Spells and Abilities)', 'CR 115.1 (Targets)'],
  examples: ['the chosen creature', 'The chosen creature'],
  rejects: [
    'the chosen creatures',
    'the chosen',
    'chosen creature',
    'the chosen permanent',
    "the chosen creature's",
    'the chosen creature card',
  ],
  parse: node<RegExpExecArray, IrNoun>(
    'noun.the-chosen-creature',
    pattern(new RegExp(`the chosen creature${BOUNDARY}(?!['’])(?! card)`, 'iu')),
    (m): Bare => ({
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
 * `noun.the-chosen-spell`: "the chosen spell" (Swallowed by Leviathan: "Choose target spell. Surveil 2, then counter the chosen spell unless ..."; CR 608.2c, 601.2c, 115.1): the one spell
 * an earlier "choose target spell" instruction of the text named. The binding pass makes it the target of that instruction. Not read: "the chosen spells", "the chosen spell's".
 */
export const NOUN_THE_CHOSEN_SPELL = defineRule<IrNoun>({
  id: 'noun.the-chosen-spell',
  family: 'noun',
  leading: ['the'],
  cites: ['CR 608.2c (Resolving Spells and Abilities)', 'CR 115.1 (Targets)'],
  examples: ['the chosen spell', 'The chosen spell'],
  rejects: ['the chosen spells', 'chosen spell', "the chosen spell's", 'the chosen'],
  parse: node<RegExpExecArray, IrNoun>(
    'noun.the-chosen-spell',
    pattern(new RegExp(`the chosen spell${BOUNDARY}(?!['’])`, 'iu')),
    (m): Bare => ({
      kind: 'noun',
      det: 'anaphor',
      filter: { raw: m[0] },
      upTo: false,
      plural: false,
      other: false,
    }),
  ),
});

export const HASHATON_G8_NOUN_RULES = [
  NOUN_THE_CHOSEN_CARDS,
  NOUN_THE_CHOSEN_CREATURE,
  NOUN_THE_CHOSEN_SPELL,
];
