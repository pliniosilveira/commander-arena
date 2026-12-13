/**
 * Condition rule of Prisoner's Dilemma: what the choices just made came to, "each opponent chose silence" (CR 101.4, 608.2d, 701.38a read for a choice; the engine's `allChose` reads the
 * tally of the choice that ran before it in the same text, and `validateCard` refuses a text with no such choice or a word the choice does not offer).
 */
import { pattern } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { defineRule } from '../registry';
import { NOT_AN_OPTION, VOTE_OPTION } from '../vote-words';

const EACH_CHOSE = new RegExp(`each opponent chose (${VOTE_OPTION})(?![\\p{L}\\p{N}-])`, 'u');

/**
 * `condition.each-opponent-chose`: "each opponent chose silence" (every choice of the opponents was that word, and at least one was made). Not read: "each player chose", "an opponent chose",
 * "each opponent chose differently", a word that is an article or a count.
 */
export const CONDITION_EACH_OPPONENT_CHOSE = defineRule<IrCondition>({
  id: 'condition.each-opponent-chose',
  family: 'condition',
  leading: [],
  cites: [
    'CR 101.4 (Handling Simultaneous Decisions)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    'each opponent chose silence',
    'each opponent chose snitch',
    'each opponent chose Fame',
  ],
  rejects: [
    'each player chose silence',
    'an opponent chose silence',
    'each opponent chose',
    'each opponent chose a',
    'each opponent chose silence and',
    'each opponent did not choose silence',
  ],
  parse: (ctx, pos) => {
    const r = pattern(EACH_CHOSE)(ctx, pos);
    if (!r.ok) return r;
    const option = r.value[1] ?? '';
    if (NOT_AN_OPTION.has(option.toLowerCase())) {
      return { ok: false as const, pos, expected: 'each opponent chose <word>' };
    }
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'allChose', option },
        span: { start: pos, end: r.pos },
        rule: 'condition.each-opponent-chose',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.choices-match`: "they match" (CR 101.4, 608.2c, Expert-Level Safe: the choices the players just made, in the choice before it in the same text, are all the same option, and
 * at least two were made). The engine's `choicesMatch`; `validateCard` refuses a text with no such choice before it. Not read: "it matches", "they don't match", "they both match", "they
 * matched", anything after "match".
 */
export const CONDITION_CHOICES_MATCH = defineRule<IrCondition>({
  id: 'condition.choices-match',
  family: 'condition',
  leading: ['they'],
  cites: [
    'CR 101.4 (Handling Simultaneous Decisions)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: ['they match'],
  rejects: [
    'it matches',
    "they don't match",
    'they both match',
    'they matched',
    'they match and',
    'they match exactly',
    'those match',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/they match(?![\p{L}\p{N}-])(?!\s+(?:and|exactly)\b)/iu)(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'choicesMatch' },
        span: { start: pos, end: r.pos },
        rule: 'condition.choices-match',
      },
      pos: r.pos,
    };
  },
});

export const CHOICE_RESULT_CONDITION_RULES = [
  CONDITION_EACH_OPPONENT_CHOSE,
  CONDITION_CHOICES_MATCH,
];
