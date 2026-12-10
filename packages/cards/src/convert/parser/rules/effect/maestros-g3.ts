/**
 * Effect rules of group 3 of the Maestros Massacre deck (issue 173): copies, tokens, piles and the friend-or-foe choice.
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrCost, IrNoun } from '../../ir/types';
import { BOUNDARY, permanentPhrase } from '../noun/phrases';
import { defineRule, family, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

/**
 * `effect.copy-each-plain`: "for each creature target player controls, create a token that's a copy of that creature" (Clone Legion; CR 707.2, 111.4, 608.2c: a token for each
 * permanent of the group, with its copiable values, made by the controller). The engine's `createCopies` of the group, with no exception (`effect.copy-each` reads the one with
 * a keyword and a quoted ability). Not read: "you control", an exception ("except ..."), another pronoun than "that <type>", a quoted ability, another verb after it.
 */
export const EFFECT_COPY_EACH_PLAIN = defineRule<Clauses>({
  id: 'effect.copy-each-plain',
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 707.2 (Copying Objects)',
    'CR 111.4 (Tokens)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    'for each creature target player controls, create a token that’s a copy of that creature',
    "for each creature target opponent controls, create a token that's a copy of that creature",
    'for each artifact target player controls, create a token that’s a copy of that artifact',
  ],
  rejects: [
    'for each creature target player controls, create a token that’s a copy of that creature, except it has haste',
    'for each creature you control, create a token that’s a copy of that creature',
    'for each creature target player controls, create a token that’s a copy of it',
    'for each creature target player controls, create a token that’s a copy of that creature and draw a card',
    'for each creature target player controls, create two tokens that are copies of that creature',
    'for each creature target player controls, create a token that’s a copy of that creature, except it has haste and "At the beginning of the end step, sacrifice ~."',
    'for each creature controls, create a token that’s a copy of that creature',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.copy-each-plain';
    // Looked at first, so that another sentence that starts with "for each" stops where it always did.
    const ahead = pattern(
      /(?=for each [a-z]+ target (?:player|opponent) controls, create a token)/iu,
    )(ctx, pos);
    if (!ahead.ok) return ahead;
    const head = sequence(
      literal('for each '),
      permanentPhrase(false, 'all'),
      literal(' '),
      family<IrNoun>('noun', { only: ['noun.player'] }),
      pattern(/ controls, create a token that['’]s a copy of that [a-z]+(?![\p{L}\p{N}'’,])/iu),
    )(ctx, pos);
    if (!head.ok) return head;
    const [, filter, , player] = head.value;
    if (filter.controller !== undefined || player.det !== 'target') return fail(ctx, pos);
    if (!/^(?:\.|$)/u.test(ctx.text.slice(head.pos))) return fail(ctx, pos);
    const objects: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { ...filter, controller: { noun: player }, raw: ctx.text.slice(pos + 9, head.pos) },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: head.pos },
      rule: id,
    };
    return {
      ok: true,
      value: [makeClause(id, 'createCopiesEach', { objects }, { start: pos, end: head.pos })],
      pos: head.pos,
    };
  },
});

/**
 * `effect.counter-that-unless-life`: "counter that spell or ability unless that player pays 4 life" (Parnesse, the Subtle Brush; CR 701.6, 118.12a, 119.4, 608.2d: the controller of the
 * spell or ability decides, and a player who cannot pay the life does not pay it). The spell or ability is the one that caused the trigger (the `triggerSubject` of a `becomesTarget`
 * trigger), as in `effect.counter-that-unless`. The engine's `counterUnlessPays` with a `payLife` cost. Not read: "its controller" (that rule's wording), a cost that is not a number of
 * life, 0 life, "that ability" alone, a second instruction after the clause.
 */
export const EFFECT_COUNTER_THAT_UNLESS_LIFE = defineRule<Clauses>({
  id: 'effect.counter-that-unless-life',
  family: 'effect',
  leading: ['counter'],
  cites: [
    'CR 701.6 (Counter)',
    'CR 118.12a (Costs)',
    'CR 119.4 (Life)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    'counter that spell or ability unless that player pays 4 life',
    'counter that spell unless that player pays 2 life',
  ],
  rejects: [
    'counter that spell or ability',
    'counter that spell or ability unless its controller pays 4 life',
    'counter that spell or ability unless that player pays {2}',
    'counter that spell or ability unless that player pays 0 life',
    'counter that ability unless that player pays 4 life',
    'counter that spell or ability unless that player pays 4 life and draw a card',
    'counter target spell unless that player pays 4 life',
    'counter that spell or ability unless that player pays X life',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      sequence(
        literal('counter '),
        spanned(pattern(new RegExp(`that spell(?: or ability)?${BOUNDARY}`, 'iu'))),
        pattern(
          new RegExp(` unless that player pays ([1-9][0-9]*) life${BOUNDARY}(?=\\.|$)`, 'iu'),
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, word, life] = r.value.value;
    const amount = Number(life[1]);
    const objects: IrNoun = {
      kind: 'noun',
      det: 'triggerSubject',
      filter: { raw: word.value[0].toLowerCase() },
      upTo: false,
      plural: false,
      other: false,
      span: word.span,
      rule: 'effect.counter-that-unless-life',
    };
    const cost: IrCost = {
      kind: 'payLife',
      amount: { kind: 'number', value: amount, span: r.value.span },
      span: r.value.span,
      rule: 'effect.counter-that-unless-life',
    };
    return {
      ok: true,
      value: [
        makeClause(
          'effect.counter-that-unless-life',
          'counterUnlessPays',
          {
            objects,
            cost: {
              kind: 'costList',
              costs: [cost],
              span: r.value.span,
              rule: 'effect.counter-that-unless-life',
            },
          },
          r.value.span,
        ),
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.return-other-exiled-with-self-to-graveyard`: "return each other card exiled with ~ to its owner's graveyard" (Mimic Vat's Imprint; CR 607.2a: the cards the permanent exiled with
 * its linked ability, CR 400.3: a card goes to its owner's graveyard). The cards the permanent remembers other than the one the instruction before it exiled (`moved`): the lowering
 * refuses the clause where no instruction exiled before it. Not read: "each card", "target", another zone, another permanent than the tilde.
 */
export const EFFECT_RETURN_OTHER_EXILED_WITH_SELF = defineRule<Clauses>({
  id: 'effect.return-other-exiled-with-self-to-graveyard',
  family: 'effect',
  leading: ['return'],
  cites: [
    'CR 607.2a (Linked Abilities)',
    'CR 400.3 (General)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    'return each other card exiled with ~ to its owner’s graveyard',
    "return each other card exiled with ~ to its owner's graveyard",
  ],
  rejects: [
    'return each card exiled with ~ to its owner’s graveyard',
    'return each other card exiled with ~ to its owner’s hand',
    'return each other card exiled with ~ to your graveyard',
    'return target card exiled with ~ to its owner’s graveyard',
    'return each other card exiled with ~ to its owner’s graveyard and draw a card',
    'return each other card exiled with this creature to its owner’s graveyard',
    'return each other card exiled with ~ to its owner’s graveyard, then draw a card',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `return each other card exiled with ~ to its owner['’]s graveyard${BOUNDARY}(?!,| and\\b| then\\b)`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [
        makeClause(
          'effect.return-other-exiled-with-self-to-graveyard',
          'returnOtherLinkedToGraveyard',
          {},
          r.value.span,
        ),
      ],
      pos: r.pos,
    };
  },
});

export const MAESTROS_G3_EFFECT_RULES = [
  EFFECT_COPY_EACH_PLAIN,
  quietly(EFFECT_RETURN_OTHER_EXILED_WITH_SELF),
  quietly(EFFECT_COUNTER_THAT_UNLESS_LIFE),
];
