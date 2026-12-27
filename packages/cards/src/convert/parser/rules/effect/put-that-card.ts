/**
 * Effect rule of the Lorwyn Eclipsed reanimation wording (The Reaper, King No More): "put that card onto the battlefield under your control", the card a creature became when it
 * died. It says what "return that card to the battlefield under your control" says (`effect.return`), with the verb "put": the engine's `moveToZone` of the card the creature
 * became (`triggerCard`) to the battlefield.
 */
import { literal, map, optional, pattern, sequence } from '../../combinators';
import type { IrNoun, IrZoneSpec } from '../../ir/types';
import { defineRule, family, quietly, spanned } from '../registry';
import { type Clauses, makeClause, operands, single, UNDER_CONTROL } from './operands';

const ID = 'effect.put-that-card-onto-battlefield';

/** " onto the battlefield", then "tapped" and the control when the text says them, in that order. */
const ONTO_THE_BATTLEFIELD = map(
  spanned(
    sequence(
      pattern(/ onto the battlefield/iu),
      optional(literal(' tapped'), null),
      optional(UNDER_CONTROL, null),
    ),
  ),
  ({ value: [, tapped, whose], span }): IrZoneSpec => ({
    kind: 'zoneSpec',
    zone: 'battlefield',
    ...(tapped === null ? {} : { tapped: true }),
    ...(whose === null ? {} : { whose }),
    span,
    rule: ID,
  }),
);

/**
 * `effect.put-that-card-onto-battlefield`: "put that card onto the battlefield", "put that card onto the battlefield under your control", "put that card onto the battlefield
 * tapped" (CR 400.7, 603.10a, 110.2a: the card the permanent that died became in the graveyard, put onto the battlefield under the control of the player the text names, or of
 * the controller of the effect). The lowering reads it only in a trigger about a permanent that died (it refuses another "that card"). Not read: "it", "put that card onto the
 * battlefield attached to ...", "put that card into your hand" and a card chosen by an earlier instruction.
 */
export const EFFECT_PUT_THAT_CARD_ONTO_BATTLEFIELD = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['put'],
  cites: [
    'CR 400.7 (General)',
    'CR 603.10a (Handling Triggered Abilities)',
    'CR 110.2a (Permanents)',
  ],
  examples: [
    'put that card onto the battlefield',
    'put that card onto the battlefield under your control',
    'put that card onto the battlefield tapped under your control',
    "put that card onto the battlefield under its owner's control",
    // Tergrid (CR 400.7): "from a graveyard" says where the card is.
    'put that card from a graveyard onto the battlefield under your control',
  ],
  rejects: [
    'put that card from exile onto the battlefield',
    'put that card into your hand',
    'put that card onto the battlefield attached to it',
    'put that card onto your battlefield',
    'put those cards onto the battlefield',
    'put that cards onto the battlefield',
    'put that card',
    'put it onto the battlefield under your control',
  ],
  parse: single(
    ID,
    sequence(
      literal('put '),
      operands(['noun.that-card'], ID),
      optional(literal(' from a graveyard'), null),
      ONTO_THE_BATTLEFIELD,
    ),
    ([, objects, , to]) => ({ verb: 'return', args: { objects, to } }),
  ),
});

/**
 * `effect.put-that-card-at-end-step` (Desert Warfare): "put that card onto the battlefield under your control at the beginning of your next end step" (CR 603.7, 603.7c, 400.7, 110.2a):
 * the card a sacrifice or a card put into a graveyard is about, brought back by a delayed triggered ability the instruction creates, if it is still in the graveyard then. The control is
 * "under your control" and the time the controller's next end step: no other control, no "the next end step" (whoever's), no "tapped", no other card.
 */
export const EFFECT_PUT_THAT_CARD_AT_END_STEP = quietly(
  defineRule<Clauses>({
    id: 'effect.put-that-card-at-end-step',
    family: 'effect',
    leading: ['put'],
    cites: [
      'CR 603.7 (Handling Triggered Abilities)',
      'CR 603.7c (Handling Triggered Abilities)',
      'CR 400.7 (General)',
      'CR 110.2a (Permanents)',
    ],
    examples: [
      'put that card onto the battlefield under your control at the beginning of your next end step',
    ],
    rejects: [
      'put that card onto the battlefield under your control',
      'put that card onto the battlefield under your control at the beginning of the next end step',
      'put that card onto the battlefield under your control at the beginning of your end step',
      'put that card onto the battlefield under your control at the beginning of your next upkeep',
      "put that card onto the battlefield under its owner's control at the beginning of your next end step",
      'put that card onto the battlefield at the beginning of your next end step',
      'put that card onto the battlefield tapped under your control at the beginning of your next end step',
      'put those cards onto the battlefield under your control at the beginning of your next end step',
      'put it onto the battlefield under your control at the beginning of your next end step',
      'put that card into your hand at the beginning of your next end step',
    ],
    parse: (ctx, pos) => {
      const r = sequence(
        literal('put '),
        family<IrNoun>('noun', { only: ['noun.that-card'] }),
        literal(' onto the battlefield under your control'),
        pattern(/ at the beginning of your next end step(?![\p{L}\p{N}])/iu),
      )(ctx, pos);
      if (!r.ok) return r;
      const [, objects] = r.value;
      const to: IrZoneSpec = {
        kind: 'zoneSpec',
        zone: 'battlefield',
        whose: 'you',
        span: { start: objects.span.end, end: r.pos },
        rule: 'effect.put-that-card-at-end-step',
      };
      const clause = makeClause(
        'effect.put-that-card-at-end-step',
        'delayedPutThatCard',
        { objects, to },
        { start: pos, end: r.pos },
      );
      return { ok: true, value: [clause], pos: r.pos };
    },
  }),
);

export const PUT_THAT_CARD_EFFECT_RULES = [
  EFFECT_PUT_THAT_CARD_AT_END_STEP,
  EFFECT_PUT_THAT_CARD_ONTO_BATTLEFIELD,
].map(quietly);
