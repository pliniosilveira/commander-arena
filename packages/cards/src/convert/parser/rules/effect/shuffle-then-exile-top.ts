/**
 * Effect rule of Urza, Lord High Artificer: "Shuffle your library, then exile the top card." (CR 701.24, 701.13, 401.1). The exile names no library: the sentence has just said whose
 * library it shuffled, so "the top card" is the top card of that library. The rule reads the two instructions together and gives the same shuffle as `effect.shuffle` and the same exile as
 * `effect.exile-top`, in that order; what follows ("Until end of turn, you may play that card ...") names the exiled card as it does after `effect.exile-top`.
 */
import { choice, fail, map, pattern, satisfy, sequence } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { quantity } from '../amount/index';
import { defineRule, quietly, spanned } from '../registry';
import { BOUNDARY, number } from './dragons';
import { type Clauses, makeClause } from './operands';
import { impliedYou } from './player';

const ID = 'effect.shuffle-then-exile-top';

/**
 * `effect.shuffle-then-exile-top`: "shuffle your library, then exile the top card" and "... the top two cards" (two or more, in digits or words). Not read: a library named after the exile
 * (`effect.shuffle` and `effect.exile-top` read "shuffle your library, then exile the top card of your library" one by one), "face down", X (Magus of the Mind's X is defined after it),
 * "reveal" and "mill" instead of "exile", and another player's library.
 */
export const EFFECT_SHUFFLE_THEN_EXILE_TOP = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['shuffle'],
  cites: ['CR 701.24 (Shuffle)', 'CR 701.13 (Exile)', 'CR 401.1 (Library)'],
  examples: [
    'shuffle your library, then exile the top card',
    'shuffle your library, then exile the top four cards',
    'shuffle your library, then exile the top 2 cards',
  ],
  rejects: [
    'shuffle your library, then exile the top card of your library',
    'shuffle your library, then exile the top card face down',
    'shuffle your library, then exile the top X cards',
    'shuffle your library, then exile the top one cards',
    'shuffle your library, then exile the top two card',
    'shuffle your library, then reveal the top card',
    'shuffle your library then exile the top card',
    'shuffle their library, then exile the top card',
  ],
  parse: (ctx, pos) => {
    const shuffle = spanned(pattern(/shuffle your library/iu))(ctx, pos);
    if (!shuffle.ok) return shuffle;
    const exile = sequence(
      pattern(/, then /iu),
      spanned(
        sequence(
          pattern(/exile the top /iu),
          choice<number>(
            map(pattern(new RegExp(`card${BOUNDARY}`, 'iu')), () => 1),
            map(
              sequence(
                satisfy(quantity, (n) => n >= 2),
                pattern(new RegExp(` cards${BOUNDARY}`, 'iu')),
              ),
              ([n]) => n,
            ),
          ),
        ),
      ),
    )(ctx, shuffle.pos);
    if (!exile.ok) return exile;
    // The library is named by the shuffle alone: a library named again, or "face down", is read by the other rules.
    const after = pattern(/ (?:of|face)(?![\p{L}\p{N}])/iu)(ctx, exile.pos);
    if (after.ok) return fail(ctx, pos);
    const exiled = exile.value[1];
    const count: IrAmount = number(exiled.value[1], exiled.span);
    return {
      ok: true,
      value: [
        makeClause(ID, 'shuffle', { player: impliedYou(ID, pos) }, shuffle.value.span),
        makeClause(ID, 'exileTop', { count }, exiled.span),
      ],
      pos: exile.pos,
    };
  },
});

export const SHUFFLE_THEN_EXILE_TOP_EFFECT_RULES = [EFFECT_SHUFFLE_THEN_EXILE_TOP].map(quietly);
