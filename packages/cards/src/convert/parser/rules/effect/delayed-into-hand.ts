/**
 * Effect rule of Necropotence: "Exile the top card of your library face down. Put that card into your hand at the beginning of your next end step." (CR 603.7, 603.7c, 400.7j, 406.3).
 * The two sentences are kept together by the segmenter. The lowering of the second is `lower/delayed-into-hand.ts`.
 */
import { fail, pattern } from '../../combinators';
import { defineRule, quietly } from '../registry';
import { flag, number } from './dragons';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.exile-top-then-into-hand-at-end-step';

/**
 * `effect.exile-top-then-into-hand-at-end-step`: "Exile the top card of your library face down. Put that card into your hand at the beginning of your next end step." (CR 406.3: no
 * player may look at the card while it is exiled face down; CR 603.7: the second instruction creates a delayed triggered ability; CR 603.7c, 400.7j: it is about the card the exile
 * moved, in exile, and does nothing once that card has left exile). "Your next end step" waits for the end step of the controller's turn, "the next end step" for the next one of any
 * turn. The engine's `exileTop` face down, remembered by nothing (the delayed ability names the card itself, so no ability of the permanent reads it as "exiled with" it), then
 * `delayedTrigger`. Not read: more than one card, the cards face up, another zone or step, more text.
 */
export const EFFECT_EXILE_TOP_THEN_INTO_HAND_AT_END_STEP = quietly(
  defineRule<Clauses>({
    id: ID,
    family: 'effect',
    leading: ['exile'],
    cites: [
      'CR 406.3 (Exile)',
      'CR 603.7 (Handling Triggered Abilities)',
      'CR 603.7c (Handling Triggered Abilities)',
      'CR 400.7j (General)',
    ],
    examples: [
      'exile the top card of your library face down. put that card into your hand at the beginning of your next end step',
      'Exile the top card of your library face down. Put that card into your hand at the beginning of your next end step',
      'exile the top card of your library face down. put that card into your hand at the beginning of the next end step',
    ],
    rejects: [
      'exile the top card of your library face down. put that card into your hand at the beginning of your next upkeep',
      'exile the top card of your library. put that card into your hand at the beginning of your next end step',
      'exile the top two cards of your library face down. put that card into your hand at the beginning of your next end step',
      'exile the top card of your library face down. put that card into your graveyard at the beginning of your next end step',
      'exile the top card of your library face down. put that card into your hand at the beginning of your next end step and draw a card',
    ],
    parse: (ctx, pos) => {
      const r = pattern(
        /exile the top card of your library face down\. put that card into your hand at the beginning of (your|the) next end step(?![\p{L}\p{N}])/iu,
      )(ctx, pos);
      if (!r.ok) return r;
      if (!/^(?:\.|$)/u.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
      const split = ctx.text.indexOf('.', pos) + 1;
      const first = { start: pos, end: split - 1 };
      const second = { start: split + 1, end: r.pos };
      return {
        ok: true,
        value: [
          makeClause(
            ID,
            'exileTop',
            { count: number(1, first), faceDown: flag(ID, true, first) },
            first,
          ),
          makeClause(
            ID,
            'putExiledIntoHandAtEndStep',
            { yours: flag(ID, (r.value[1] ?? '').toLowerCase() === 'your', second) },
            second,
          ),
        ],
        pos: r.pos,
      };
    },
  }),
);

export const DELAYED_INTO_HAND_EFFECT_RULES = [EFFECT_EXILE_TOP_THEN_INTO_HAND_AT_END_STEP];
