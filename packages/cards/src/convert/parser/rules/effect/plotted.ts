/**
 * Effect rule of the plot designation given by an effect (Jace Reawakened: "You may exile a nonland card with mana value 3 or less from your hand. If you do, it becomes plotted."):
 * "it becomes plotted" (CR 702.170a-d). The lowering is in `lower/plotted.ts`; the exile is `effect.exile-chosen-hand-nonland-card-by-mana-value` and "If you do" the sentence condition.
 */
import { literal, sequence } from '../../combinators';
import { defineRule, quietly } from '../registry';
import { type Clauses, operands, single } from './operands';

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

export const PLOTTED_EFFECT_RULES = [EFFECT_BECOMES_PLOTTED].map(quietly);
