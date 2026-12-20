/**
 * Effect rule of the plot designation given by an effect (Jace Reawakened: "You may exile a nonland card with mana value 3 or less from your hand. If you do, it becomes plotted."):
 * "it becomes plotted" (CR 702.170a-d). The lowering is in `lower/plotted.ts`; the exile is `effect.exile-chosen-hand-nonland-card-by-mana-value` and "If you do" the sentence condition.
 */
import { literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrArg } from '../../ir/types';
import { defineRule, family, quietly } from '../registry';
import { type Clauses, operands, single } from './operands';

const NUMBER = family<IrArg>('amount', { only: ['amount.number'] });

const BECOMES_PLOTTED = 'effect.becomes-plotted';

/**
 * `effect.becomes-plotted`: "it becomes plotted" (CR 702.170a-d: a card in exile that an effect makes plotted may be cast by its owner from exile without paying its mana cost in a later
 * turn). The pronoun is the card an earlier instruction of the text exiled (the binding pass names it `moved`). The engine's `becomePlotted`. Not read: another subject ("that card",
 * "target card", "each of them", "they"), "becomes plotted" with more words ("becomes plotted until end of turn"), "is plotted", "plot it" (a plot ability's cost).
 */
export const EFFECT_BECOMES_PLOTTED = defineRule<Clauses>({
  id: BECOMES_PLOTTED,
  family: 'effect',
  leading: ['it'],
  cites: ['CR 702.170a (Plot)', 'CR 702.170d (Plot)'],
  examples: ['it becomes plotted', 'It becomes plotted'],
  rejects: [
    'that card becomes plotted',
    'target card becomes plotted',
    'they become plotted',
    'it becomes plotted until end of turn',
    'it is plotted',
    'it becomes a plotted card',
    'it becomes plotted and you draw a card',
    'plot it',
    'becomes plotted',
  ],
  parse: single(
    BECOMES_PLOTTED,
    sequence(
      operands(['noun.it'], BECOMES_PLOTTED),
      literal(' becomes plotted'),
      // Nothing joined to the clause: a join says a second instruction, which is not read.
      (ctx, pos) =>
        /^(?=[.,;:]|$)/u.test(ctx.text.slice(pos))
          ? { ok: true, value: null, pos }
          : { ok: false, pos },
    ),
    ([objects]) => ({ verb: 'becomePlotted', args: { objects } }),
  ),
});

const LOOK_PLOTTED = 'effect.look-exile-nonland-plotted-rest-hand';

/**
 * `effect.look-exile-nonland-plotted-rest-hand`: "look at the top three cards of your library. You may exile a nonland card from among them. If you do, it becomes plotted. Put the rest into
 * your hand." (Make Your Own Luck; CR 401.2, 406.3, 702.170c-d): four sentences that `splitSentences` keeps together. The engine's `lookAtTop` of the controller's library with `take.to`
 * `exile` (an offer of one nonland card) and the rest into the hand, then `becomePlotted` of the card exiled (none when the offer is declined: "If you do"). Not read: another card kind,
 * another rest, another player's library, one card looked at.
 */
export const EFFECT_LOOK_EXILE_NONLAND_PLOTTED = defineRule<Clauses>({
  id: LOOK_PLOTTED,
  family: 'effect',
  leading: ['look'],
  cites: ['CR 401.2 (Library)', 'CR 406.3 (Exile)', 'CR 702.170c (Plot)', 'CR 702.170d (Plot)'],
  examples: [
    'look at the top three cards of your library. You may exile a nonland card from among them. If you do, it becomes plotted. Put the rest into your hand',
    'look at the top four cards of your library. you may exile a nonland card from among them. if you do, it becomes plotted. put the rest into your hand',
  ],
  rejects: [
    'look at the top three cards of your library. You may exile a creature card from among them. If you do, it becomes plotted. Put the rest into your hand',
    'look at the top three cards of your library. You may exile a nonland card from among them. If you do, it becomes plotted. Put the rest into your graveyard',
    "look at the top three cards of target opponent's library. You may exile a nonland card from among them. If you do, it becomes plotted. Put the rest into your hand",
    'look at the top one card of your library. You may exile a nonland card from among them. If you do, it becomes plotted. Put the rest into your hand',
    'look at the top three cards of your library. You may exile a nonland card from among them. Put the rest into your hand',
  ],
  parse: single(
    LOOK_PLOTTED,
    sequence(
      literal('look at the top '),
      satisfy(NUMBER, (a) => a.kind === 'number' && a.value >= 2),
      pattern(
        / cards of your library\. you may exile a nonland card from among them\. if you do, it becomes plotted\. put the rest into your hand(?![\p{L}\p{N}])/iu,
      ),
    ),
    ([, count]) => ({ verb: 'lookExileNonlandPlotted', args: { count } }),
  ),
});

export const PLOTTED_EFFECT_RULES = [EFFECT_BECOMES_PLOTTED, EFFECT_LOOK_EXILE_NONLAND_PLOTTED].map(
  quietly,
);
