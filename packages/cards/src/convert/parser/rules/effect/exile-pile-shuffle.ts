/**
 * Effect rule of Triumph of Saint Katherine (Forces of the Imperium deck): "Exile it and the top six cards of your library in a face-down pile. If you do, shuffle that pile and put it back
 * on top of your library." The two sentences are one instruction (`segment.ts` joins them): "that pile" is the pile of the first.
 */
import { literal, pattern, satisfy, sequence } from '../../combinators';
import { quantity } from '../amount/index';
import { defineRule, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.exile-pile-shuffle-back';

/**
 * `effect.exile-pile-shuffle-back` (CR 406.3, 701.24, 401.4, 603.10a; ruling 2024-01-12): the controller exiles the card the permanent became and the top cards of their library in a
 * face-down pile; if they did, the pile is shuffled and put back on top of the library. The engine's `exilePileShuffleBack`. Not read: another number of cards below one, another
 * library ("target player's library"), "face up", the bottom of the library, a missing "If you do".
 */
export const EFFECT_EXILE_PILE_SHUFFLE_BACK = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['exile'],
  cites: [
    'CR 406.3 (Exile)',
    'CR 701.24 (Shuffle)',
    'CR 401.4 (Library)',
    'CR 603.10a (Handling Triggered Abilities)',
  ],
  examples: [
    'exile it and the top six cards of your library in a face-down pile. If you do, shuffle that pile and put it back on top of your library',
    'exile it and the top two cards of your library in a face-down pile. If you do, shuffle that pile and put it back on top of your library',
  ],
  rejects: [
    'exile it and the top six cards of your library in a face-down pile',
    'exile it and the top six cards of your library in a face-up pile. If you do, shuffle that pile and put it back on top of your library',
    "exile it and the top six cards of target player's library in a face-down pile. If you do, shuffle that pile and put it back on top of that library",
    'exile it and the top six cards of your library in a face-down pile. If you do, shuffle that pile and put it on the bottom of your library',
    'exile it and the top zero cards of your library in a face-down pile. If you do, shuffle that pile and put it back on top of your library',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('exile it and the top '),
      spanned(satisfy(quantity, (n) => n >= 1)),
      pattern(
        / cards of your library in a face-down pile\. if you do, shuffle that pile and put it back on top of your library(?![\p{L}\p{N}])/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, count] = r.value;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [
        makeClause(
          ID,
          'exilePileShuffleBack',
          { count: { kind: 'number', value: count.value, span: count.span } },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

export const EXILE_PILE_SHUFFLE_EFFECT_RULES = [EFFECT_EXILE_PILE_SHUFFLE_BACK].map(quietly);
