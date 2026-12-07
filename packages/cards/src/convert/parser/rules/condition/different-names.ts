/**
 * Conditions of the win-by-names cards (Biovisionary, Liliana's Contract, Maze's End; issue 140): "you control four or more creatures named ~" and "you control four or more Demons
 * with different names" (CR 201.2: a name is a characteristic; CR 603.4, 104.2b).
 */
import { literal, map, pattern, satisfy, sequence } from '../../combinators';
import type { IrAmount, IrCondition, IrNoun } from '../../ir/types';
import { quantity } from '../amount/index';
import { BOUNDARY, permanentPhrase, withoutZone } from '../noun/phrases';
import { defineRule, spanned } from '../registry';

/**
 * `condition.control-named-self`: "you control four or more creatures named ~" (CR 201.2, 603.4): at least that many creatures with the name of the card the text is on (the tilde)
 * among the permanents its controller controls, as the condition is looked at. The engine's `controlsAtLeast` of a filter with that `named`; the lowering gives the card's own name,
 * and refuses it when the card has a shorter name for the tilde. Not read: fewer, another name, a card type other than creature, a controller or "other" in the phrase, the singular.
 */
export const CONDITION_CONTROL_NAMED_SELF = defineRule<IrCondition>({
  id: 'condition.control-named-self',
  family: 'condition',
  leading: ['you'],
  cites: ['CR 201.2 (Name)', 'CR 603.4 (Handling Triggered Abilities)'],
  examples: [
    'you control four or more creatures named ~',
    'you control two or more creatures named ~',
    'you control 3 or more creatures named ~',
  ],
  rejects: [
    'you control four or more creatures named ~.',
    'you control four or more creatures named Biovisionary',
    'you control four or more creatures named',
    'you control four or more creatures',
    'you control four or fewer creatures named ~',
    'you control four or more artifacts named ~',
    'you control four or more other creatures named ~',
    'you control four or more creature named ~',
    'you control a creature named ~',
    'an opponent controls four or more creatures named ~',
    'you control four or more creatures named ~s',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('you control '),
      spanned(satisfy(quantity, (n) => n >= 1)),
      pattern(new RegExp(` or more creatures named ~${BOUNDARY}`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    const count = r.value[1];
    const span = { start: pos, end: r.pos };
    const rule = 'condition.control-named-self';
    const noun: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: { types: ['creature'], namedSelf: true, raw: 'creatures named ~' },
      upTo: false,
      plural: true,
      other: false,
      span,
      rule,
    };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: {
          kind: 'control',
          noun,
          atLeast: { kind: 'number', value: count.value, span: count.span },
        },
        span,
        rule,
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.control-different-names`: "you control four or more Demons with different names", "you control ten or more Gates with different names" (CR 201.2, 603.4): at least that
 * many different names among the permanents its controller controls that match, each name counted once however many permanents have it. The engine's `amountIs` of a
 * `differentNamesAmong`, worked out when the condition is read. Not read: fewer, no number, "the same name", "different powers", a controller of its own in the phrase, "other".
 */
export const CONDITION_CONTROL_DIFFERENT_NAMES = defineRule<IrCondition>({
  id: 'condition.control-different-names',
  family: 'condition',
  leading: ['you'],
  cites: ['CR 201.2 (Name)', 'CR 603.4 (Handling Triggered Abilities)'],
  examples: [
    'you control four or more Demons with different names',
    'you control ten or more Gates with different names',
    'you control three or more creatures with different names',
    'you control 7 or more lands with different names',
  ],
  rejects: [
    'you control four or more Demons with different names.',
    'you control four or more Demons with the same name',
    'you control four or more Demons with different powers',
    'you control four or more Demons with a different name',
    'you control four or more Demons',
    'you control four or fewer Demons with different names',
    'you control four or more Demon with different names',
    'you control four or more Demons you control with different names',
    'you control a Demon with different names',
    'an opponent controls four or more Demons with different names',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('you control '),
      spanned(satisfy(quantity, (n) => n >= 1)),
      literal(' or more '),
      satisfy(
        map(permanentPhrase(true, 'all'), withoutZone),
        (filter) => filter.controller === undefined && filter.anyOf === undefined,
      ),
      pattern(new RegExp(` with different names${BOUNDARY}`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, count, , filter] = r.value;
    const span = { start: pos, end: r.pos };
    const rule = 'condition.control-different-names';
    const of: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: { ...filter, controller: 'you' },
      upTo: false,
      plural: true,
      other: false,
      span,
      rule,
    };
    const amount: IrAmount = { kind: 'differentNamesAmong', of, span };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'amountIs', amount, compare: { cmp: 'atLeast', value: count.value } },
        span,
        rule,
      },
      pos: r.pos,
    };
  },
});

export const DIFFERENT_NAMES_CONDITION_RULES = [
  CONDITION_CONTROL_NAMED_SELF,
  CONDITION_CONTROL_DIFFERENT_NAMES,
];
