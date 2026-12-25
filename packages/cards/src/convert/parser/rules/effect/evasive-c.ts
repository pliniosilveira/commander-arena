/**
 * Effect rules of the Evasive Maneuvers deck (issue 218): Wash Out's return of every permanent of a chosen color and Tempt with Glory's tempting offer of counters.
 */
import { literal, pattern, sequence } from '../../combinators';
import type { IrNoun, IrZoneSpec } from '../../ir/types';
import { defineRule, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const RETURN_ID = 'effect.return-all-of-chosen-color';

/**
 * `effect.return-all-of-chosen-color`: "return all permanents of the color of your choice to their owners' hands" (CR 105.1, 608.2d: the color is chosen as the spell resolves; CR 400.3: each
 * card goes to its owner's hand). Two clauses, the engine's `chooseColor` and the return of the permanents "of the chosen color". Not read: "of a color", "of that color", another zone, a
 * kind narrower than permanents, "target color".
 */
export const EFFECT_RETURN_ALL_OF_CHOSEN_COLOR = defineRule<Clauses>({
  id: RETURN_ID,
  family: 'effect',
  leading: ['return'],
  cites: ['CR 105.1 (Colors)', 'CR 608.2d (Resolving Spells and Abilities)', 'CR 400.3 (General)'],
  examples: [
    "return all permanents of the color of your choice to their owners' hands",
    'Return all permanents of the color of your choice to their owners’ hands',
  ],
  rejects: [
    'return all permanents of the color of your choice to your hand',
    "return all creatures of the color of your choice to their owners' hands",
    "return all permanents of a color to their owners' hands",
    "return all permanents of the colors of your choice to their owners' hands",
    "return target permanent of the color of your choice to its owner's hand",
    'return all permanents of the color of your choice',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('return '),
      spanned(literal('all permanents of the color of your choice')),
      spanned(pattern(/ to their owners['’] hands(?![\p{L}\p{N}])/iu)),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, group, hand] = r.value;
    const objects: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { chosen: 'color', raw: 'permanents of the color of your choice' },
      upTo: false,
      plural: true,
      other: false,
      span: group.span,
      rule: RETURN_ID,
    };
    const to: IrZoneSpec = {
      kind: 'zoneSpec',
      zone: 'hand',
      whose: 'owner',
      span: hand.span,
      rule: RETURN_ID,
    };
    return {
      ok: true,
      value: [
        { ...makeClause(RETURN_ID, 'chooseColor', {}, group.span), connector: 'and' },
        makeClause(RETURN_ID, 'return', { objects, to }, { start: pos, end: r.pos }),
      ],
      pos: r.pos,
    };
  },
});

const OFFER_ID = 'effect.tempting-offer-counters';

/**
 * `effect.tempting-offer-counters`: "each opponent may put a +1/+1 counter on each creature they control. For each opponent who does, put a +1/+1 counter on each creature you control."
 * (Tempt with Glory; CR 101.4: the opponents decide in turn order, CR 608.2d, 122.1). The two sentences are one instruction (`segment-peace-offering.ts`). Not read: another counter, another
 * number of counters, another kind of permanent, "each player", a second sentence that does something else.
 */
export const EFFECT_TEMPTING_OFFER_COUNTERS = defineRule<Clauses>({
  id: OFFER_ID,
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 101.4 (Golden Rules)',
    'CR 122.1 (Counters)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    'each opponent may put a +1/+1 counter on each creature they control. for each opponent who does, put a +1/+1 counter on each creature you control',
  ],
  rejects: [
    'each opponent may put a +1/+1 counter on each creature they control',
    'each player may put a +1/+1 counter on each creature they control. for each player who does, put a +1/+1 counter on each creature you control',
    'each opponent may put two +1/+1 counters on each creature they control. for each opponent who does, put two +1/+1 counters on each creature you control',
    'each opponent may put a -1/-1 counter on each creature they control. for each opponent who does, put a -1/-1 counter on each creature you control',
    'each opponent may put a +1/+1 counter on each creature they control. for each opponent who does, draw a card',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /each opponent may put a \+1\/\+1 counter on each creature they control\. for each opponent who does, put a \+1\/\+1 counter on each creature you control(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [makeClause(OFFER_ID, 'temptingOfferCounters', {}, span)],
      pos: r.pos,
    };
  },
});

export const EVASIVE_C_EFFECT_RULES = [
  EFFECT_RETURN_ALL_OF_CHOSEN_COLOR,
  EFFECT_TEMPTING_OFFER_COUNTERS,
];
