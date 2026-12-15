/**
 * `amount.for-each-foretold`: "for each foretold card you own in exile" (CR 702.143c-d, 108.3, 608.2c): how many cards in exile that "you" own became foretold, by the special action or by an
 * effect. A card in exile is its owner's object, so the count reads the owner, not a controller. The engine's `ObjectFilter.foretold` is the selector.
 */
import { literal, pattern, sequence } from '../../combinators';
import type { IrAmount, IrNoun } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, quietly } from '../registry';

export const AMOUNT_FOR_EACH_FORETOLD = defineRule<IrAmount>({
  id: 'amount.for-each-foretold',
  family: 'amount',
  leading: ['for'],
  cites: [
    'CR 702.143c (Foretell)',
    'CR 702.143d (Foretell)',
    'CR 108.3 (Owner)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: ['for each foretold card you own in exile'],
  rejects: [
    'for each foretold card you control',
    'for each foretold card in exile',
    'for each foretold card you own',
    'for each foretold card you own in your graveyard',
    'for each foretold cards you own in exile',
    'for each card you own in exile',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('for each foretold card you own in exile'),
      pattern(new RegExp(`(?=${BOUNDARY})`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    const raw = 'foretold card you own in exile';
    const noun: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { zone: 'exile', ownedByYou: true, foretold: true, card: true, raw },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: r.pos },
      rule: 'amount.for-each-foretold',
    };
    return {
      ok: true,
      value: { kind: 'countOf', of: noun, span: { start: pos, end: r.pos } },
      pos: r.pos,
    };
  },
});

/** Quiet: a line this rule does not read must stop where it always did, with the diagnostics of `amount.for-each`. */
export const FORETOLD_AMOUNT_RULES = [quietly(AMOUNT_FOR_EACH_FORETOLD)];
