/**
 * Effect rule of Saheeli, the Gifted (the Exquisite Invention deck): "For each artifact you control, create a token that's a copy of it." The sentences after it ("Those tokens gain
 * haste. Exile those tokens at the beginning of the next end step.") are `effect.made-tokens-gain-keywords` and `effect.end-step-made-tokens`. The lowering is `createCopiesEach`
 * (`lower/maestros-g3.ts`): the engine's `createCopies` of the group.
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { BOUNDARY, permanentPhrase } from '../noun/phrases';
import { defineRule, quietly } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.copy-each-you-control-it';

/**
 * `effect.copy-each-you-control-it`: "for each artifact you control, create a token that's a copy of it" (Saheeli, the Gifted; CR 707.2, 111.4, 608.2c: one token for each permanent of
 * the group the controller has as the instruction is carried out, with its copiable values, so a token copies what it copies, X in a mana cost is 0, and nothing of counters, damage or
 * other effects). "It" is the permanent gone through. The engine's `createCopies` of the group, with no exception. Not read: a group of an opponent or of a target player, "that
 * artifact" (another rule's wording), an exception, a number of copies, a tapped token, another instruction in the same sentence.
 */
export const EFFECT_COPY_EACH_YOU_CONTROL_IT = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 707.2 (Copying Objects)',
    'CR 111.4 (Tokens)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    "for each artifact you control, create a token that's a copy of it",
    'For each artifact you control, create a token that’s a copy of it',
    "for each creature you control, create a token that's a copy of it",
  ],
  rejects: [
    "for each artifact an opponent controls, create a token that's a copy of it",
    "for each artifact target player controls, create a token that's a copy of it",
    "for each artifact, create a token that's a copy of it",
    "for each artifact you control, create a token that's a copy of that artifact",
    "for each artifact you control, create a token that's a copy of it, except it has haste",
    "for each artifact you control, create a tapped token that's a copy of it",
    'for each artifact you control, create two tokens that are copies of it',
    "for each artifact you control, create a token that's a copy of it and draw a card",
    "for each artifact you control, create a token that's a copy of them",
  ],
  parse: (ctx, pos) => {
    const head = sequence(
      literal('for each '),
      permanentPhrase(false, 'all'),
      pattern(new RegExp(`, create a token that['’]s a copy of it${BOUNDARY}`, 'iu')),
    )(ctx, pos);
    if (!head.ok) return head;
    const filter = head.value[1];
    // Only the controller's own permanents: the phrase said "you control" (anything else is another rule's).
    if (filter.controller !== 'you') return fail(ctx, pos);
    if (!/^(?:\.|$)/u.test(ctx.text.slice(head.pos))) return fail(ctx, pos);
    const objects: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: {
        ...filter,
        raw: ctx.text.slice(pos + 'for each '.length, head.pos).split(',')[0] ?? '',
      },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: head.pos },
      rule: ID,
    };
    return {
      ok: true,
      value: [makeClause(ID, 'createCopiesEach', { objects }, { start: pos, end: head.pos })],
      pos: head.pos,
    };
  },
});

export const SAHEELI_GIFTED_EFFECT_RULES = [quietly(EFFECT_COPY_EACH_YOU_CONTROL_IT)];
