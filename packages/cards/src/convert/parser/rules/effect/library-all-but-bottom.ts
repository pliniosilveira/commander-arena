/**
 * Effect rule of Nicol Bolas, the Arisen (issue 143): "exile all but the bottom card of target player's library" (CR 701.13 Exile, 401.1 Library, 115.1 Targets; rules text unchecked).
 * The engine's `exileTop` with `exceptBottom` and `from` a target player (`lower/dragons.ts`): every card of that library but the last one is exiled, face up, one after the other.
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, family, quietly } from '../registry';
import { flag } from './dragons';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.exile-all-but-bottom-card';

/**
 * `effect.exile-all-but-bottom-card`: "exile all but the bottom card of target player's library", and (Jace, Reality Sculptor, CR 101.4) "of each opponent's library": every library the
 * player phrase names, one after the other. Not read: your own or each player's library, "cards" for more than one card, "top", "face down", another zone, an instruction after it in the
 * same sentence.
 */
export const EFFECT_EXILE_ALL_BUT_BOTTOM_CARD = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['exile'],
  cites: ['CR 701.13 (Exile)', 'CR 401.1 (Library)', 'CR 115.1 (Targets)'],
  examples: [
    "exile all but the bottom card of target player's library",
    'exile all but the bottom card of target player’s library',
    "exile all but the bottom card of target opponent's library",
    "exile all but the bottom card of each opponent's library",
  ],
  rejects: [
    'exile all but the bottom card of your library',
    "exile all but the bottom card of each player's library",
    "exile all but the bottom two cards of target player's library",
    "exile all but the top card of target player's library",
    "exile all but the bottom card of target player's graveyard",
    "exile all but the bottom card of target player's library face down",
    "exile all but the bottom card of target player's library and draw a card",
    "exile all of the bottom card of target player's library",
    "exile the bottom card of target player's library",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('exile all but the bottom card of '),
      family<IrNoun>('noun', { only: ['noun.player'] }),
      pattern(/['’]s library(?![\p{L}\p{N}])(?! face down)(?!,| and\b| then\b)/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, who] = r.value;
    // A target player: "target player", "target opponent"; or every opponent (Jace, Reality Sculptor). Not "you" and not "each player".
    const eachOpponent = who.det === 'eachOpponent';
    if (who.det !== 'target' && !eachOpponent) return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [
        makeClause(
          ID,
          'exileTop',
          {
            count: { kind: 'number', value: 1, span },
            from: who,
            exceptBottom: flag(ID, true, span),
          },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

export const LIBRARY_ALL_BUT_BOTTOM_EFFECT_RULES = [quietly(EFFECT_EXILE_ALL_BUT_BOTTOM_CARD)];
