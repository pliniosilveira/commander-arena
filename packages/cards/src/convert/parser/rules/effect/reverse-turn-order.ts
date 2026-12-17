/**
 * Effect rule of the Merciless Rage deck (issue 203), Aeon Engine: "Reverse the game's turn order."
 */
import { pattern } from '../../combinators';
import { defineRule, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

/**
 * `effect.reverse-turn-order`: "reverse the game's turn order" (CR 103.1: the default turn order proceeds clockwise from the starting player; no rule defines reversing it, the
 * engine's `reverseTurnOrder` follows the card's rulings of 2019-08-23). Said of the game with nothing after it: a different subject ("target player reverses ..."), a different
 * wording ("reverse the turn order", "reverse the games turn order") or a result that goes with it ("and draw a card") is another instruction that stays unread.
 */
export const EFFECT_REVERSE_TURN_ORDER = defineRule<Clauses>({
  id: 'effect.reverse-turn-order',
  family: 'effect',
  leading: ['reverse'],
  cites: ['CR 103.1 (Starting the Game)', 'CR 101.4 (APNAP)'],
  examples: ["Reverse the game's turn order", 'reverse the game’s turn order'],
  rejects: [
    'reverse the turn order',
    'reverse the game’s turn orders',
    "reverse the game's turn order and draw a card",
    "reverse the game's turn order.",
    "target player reverses the game's turn order",
    'reverse the games turn order',
    "you may reverse the game's turn order",
    'reverse the direction of play',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(/reverse the game['’]s turn order(?![\p{L}\p{N}])/iu))(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause('effect.reverse-turn-order', 'reverseTurnOrder', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

export const REVERSE_TURN_ORDER_EFFECT_RULES = [EFFECT_REVERSE_TURN_ORDER];
