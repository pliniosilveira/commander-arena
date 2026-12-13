/**
 * Replacement rule of Mox Diamond: "If ~ would enter, you may discard a land card instead. If you do, put ~ onto the battlefield. If you don't, put it into its owner's graveyard."
 * (CR 614.1a, 614.12, 701.9, 400.3.) The permanent's controller chooses before it is on the battlefield: a card of the hand discarded lets it enter, none puts it into the graveyard.
 */
import { choice, fail, literal, map, pattern, sequence } from '../../combinators';
import type { IrAbility, IrClause, IrNoun } from '../../ir/types';
import { BOUNDARY, CARD_TYPES, NO_PARTS, toFilter, typeChoice } from '../noun/phrases';
import { defineRule, quietly } from '../registry';
import { replacement } from './shared';

const ID = 'replacement.would-enter-may-discard';

/**
 * `replacement.would-enter-may-discard`: "If ~ would enter, you may discard a land card instead. If you do, put ~ onto the battlefield. If you don't, put it into its owner's graveyard."
 * (CR 614.12, 701.9: its controller may discard one card of their hand that matches, as the permanent would enter; with one discarded it enters, with none it goes to its owner's
 * graveyard.) The engine's `asEntersDiscard`. Not read: another outcome ("exile it", a different zone for the permanent), a different discard ("two cards", "a card"), "target", a noun
 * that is not a card type, text after the three sentences, the sentences in another order or missing.
 */
export const REPLACEMENT_WOULD_ENTER_MAY_DISCARD = defineRule<IrAbility>({
  id: ID,
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 614.12 (Replacement Effects)',
    'CR 701.9 (Discard)',
    'CR 400.3 (Zones)',
    'CR 614.1a (Replacement Effects)',
  ],
  examples: [
    "If ~ would enter, you may discard a land card instead. If you do, put ~ onto the battlefield. If you don't, put it into its owner's graveyard.",
    'If ~ would enter, you may discard a land card instead. If you do, put ~ onto the battlefield. If you don’t, put it into its owner’s graveyard.',
    "If ~ would enter, you may discard an artifact or creature card instead. If you do, put ~ onto the battlefield. If you don't, put it into its owner's graveyard.",
  ],
  rejects: [
    "If ~ would enter, you may discard a land card instead. If you do, put ~ onto the battlefield. If you don't, put it into its owner's graveyard",
    'If ~ would enter, you may discard a land card instead. If you do, put ~ onto the battlefield.',
    "If ~ would enter, you may discard a card instead. If you do, put ~ onto the battlefield. If you don't, put it into its owner's graveyard.",
    "If ~ would enter, you may discard two land cards instead. If you do, put ~ onto the battlefield. If you don't, put it into its owner's graveyard.",
    "If ~ would enter, you may discard a Forest card instead. If you do, put ~ onto the battlefield. If you don't, put it into its owner's graveyard.",
    "If ~ would enter, you may discard a land card instead. If you do, put ~ onto the battlefield. If you don't, exile it.",
    "If ~ would enter, you may discard a land card instead. If you do, put ~ onto the battlefield. If you don't, put it into its owner's graveyard. ~ gets +1/+1.",
    "If ~ would enter, discard a land card instead. If you do, put ~ onto the battlefield. If you don't, put it into its owner's graveyard.",
    "If ~ would die, you may discard a land card instead. If you do, put ~ onto the battlefield. If you don't, put it into its owner's graveyard.",
  ],
  parse: (ctx, pos) => {
    const head = pattern(/if ~ would enter(?: the battlefield)?, you may discard an? /iu)(ctx, pos);
    if (!head.ok) return head;
    const tail = sequence(
      choice(
        typeChoice(CARD_TYPES, false, 'or'),
        map(pattern(new RegExp(`(${CARD_TYPES})(?= card${BOUNDARY})`, 'iu')), (m) => [
          (m[1] ?? '').toLowerCase(),
        ]),
      ),
      literal(' card instead. If you do, put ~ onto the battlefield. '),
      pattern(/if you don['’]t, put it into its owner['’]s graveyard\./iu),
    )(ctx, head.pos);
    if (!tail.ok) return fail(ctx, pos);
    const [types] = tail.value;
    const span = { start: pos, end: tail.pos };
    const what: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: {
        ...toFilter('hand', { ...NO_PARTS, controller: 'you' }, `${types.join(' or ')} card`),
        anyOf: types.map((t) => ({ types: [t], raw: t })),
        card: true,
      },
      upTo: false,
      plural: false,
      other: false,
      span,
      rule: ID,
    };
    const event: IrClause = {
      kind: 'clause',
      verb: 'entersDiscard',
      args: { what },
      optional: false,
      span,
      rule: ID,
    };
    return { ok: true, value: replacement(ID, span, event), pos: tail.pos };
  },
});

export const ENTERS_DISCARD_REPLACEMENT_RULES = [quietly(REPLACEMENT_WOULD_ENTER_MAY_DISCARD)];
