/**
 * Conditions of the cards a player has drawn this turn (Lyra, Tolarian Archangel): "you've drawn three or more cards this turn" (CR 121.1, 603.4).
 */
import { choice, literal, map, pattern, satisfy, sequence } from '../../combinators';
import type { IrAmount, IrCondition } from '../../ir/types';
import { quantity } from '../amount/index';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, spanned } from '../registry';

/**
 * `condition.drawn-cards-this-turn`: "you've drawn three or more cards this turn", "you have drawn two or more cards this turn" (CR 121.1, 603.4: the cards the controller of the
 * ability has drawn so far this turn, `SeatState.cardsDrawnThisTurn`, read as the ability triggers and again as it resolves). The engine's `amountIs` of `cardsDrawnThisTurn`. Not read:
 * "you've drawn more than one card this turn" is two or more (Proft's Eidetic Memory). Not read: "or fewer", "an opponent has drawn", "a card" (no count), one or fewer "or more", zero, "this game", a variable count, a period.
 */
export const CONDITION_DRAWN_CARDS_THIS_TURN = defineRule<IrCondition>({
  id: 'condition.drawn-cards-this-turn',
  family: 'condition',
  leading: ["you've", 'you’ve', 'you'],
  cites: ['CR 121.1 (Drawing a Card)', 'CR 603.4 (Handling Triggered Abilities)'],
  examples: [
    "you've drawn three or more cards this turn",
    'you’ve drawn three or more cards this turn',
    'you have drawn two or more cards this turn',
    "you've drawn 3 or more cards this turn",
    "you've drawn five or more cards this turn",
    "you've drawn more than one card this turn",
  ],
  rejects: [
    "you've drawn three or more cards",
    "you've drawn three or more cards this turn.",
    "you've drawn three or fewer cards this turn",
    "you've drawn one or more cards this turn",
    "you've drawn 0 or more cards this turn",
    "you've drawn X or more cards this turn",
    "you've drawn three or more cards this game",
    'an opponent has drawn three or more cards this turn',
    "you've drawn three cards this turn",
    "you've drawn three or more card this turn",
    'you draw three or more cards this turn',
    "you've drawn more than two cards this turn",
    "you've drawn more than one card",
    "you've drawn three or more cards this turn and",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      pattern(/you(?:'ve|’ve| have) drawn /iu),
      choice(
        map(
          sequence(spanned(satisfy(quantity, (n) => n >= 2)), literal(' or more cards this turn')),
          ([count]) => count.value,
        ),
        map(literal('more than one card this turn'), () => 2),
      ),
      pattern(new RegExp(BOUNDARY, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, atLeast] = r.value;
    const span = { start: pos, end: r.pos };
    const amount: IrAmount = { kind: 'cardsDrawnThisTurn', span };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'amountIs', amount, compare: { cmp: 'atLeast', value: atLeast } },
        span,
        rule: 'condition.drawn-cards-this-turn',
      },
      pos: r.pos,
    };
  },
});

export const DRAWN_THIS_TURN_CONDITION_RULES = [CONDITION_DRAWN_CARDS_THIS_TURN];
