/**
 * The amount of damage dealt to the opponents this turn (CR 120.3: damage; 102.2: opponents; Notorious Throng): "the damage dealt to your opponents this turn".
 */
import { type Parser, pattern } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { defineRule } from '../registry';

/**
 * "the damage dealt to your opponents this turn": the words, a value of `amount.where-x` and `amount.equal-to` ("..., where X is the damage dealt to your opponents this turn").
 */
export const DAMAGE_DEALT_TO_OPPONENTS_THIS_TURN: Parser<IrAmount> = (ctx, pos) => {
  // Chandra's Incinerator (CR 120.2b): "the total amount of noncombat damage".
  const r = pattern(
    /the (total amount of noncombat )?(?<!amount of )damage dealt to your opponents this turn(?![\p{L}\p{N}'’])/iu,
  )(ctx, pos);
  if (!r.ok) return r;
  return {
    ok: true,
    value: {
      kind: 'damageDealtToOpponentsThisTurn',
      ...(r.value[1] === undefined ? {} : { noncombat: true as const }),
      span: { start: pos, end: r.pos },
    },
    pos: r.pos,
  };
};

/**
 * `amount.damage-dealt-to-opponents-this-turn`: "the damage dealt to your opponents this turn" (CR 120.3, 102.2: all the damage dealt to every opponent so far this turn, added up, as the
 * instruction runs). Not read: one opponent, "combat damage", "to you", a missing "this turn", "this way", "the amount of damage", the singular.
 */
export const AMOUNT_DAMAGE_DEALT_TO_OPPONENTS_THIS_TURN = defineRule<IrAmount>({
  id: 'amount.damage-dealt-to-opponents-this-turn',
  family: 'amount',
  leading: ['the'],
  cites: ['CR 120.3 (Damage)', 'CR 102.2 (Players)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: [
    'the damage dealt to your opponents this turn',
    'The damage dealt to your opponents this turn',
    'the total amount of noncombat damage dealt to your opponents this turn',
  ],
  rejects: [
    'the damage dealt to your opponents',
    'the damage dealt to your opponent this turn',
    'the damage dealt to target opponent this turn',
    'the combat damage dealt to your opponents this turn',
    'the damage dealt to you this turn',
    'the damage dealt to your opponents this way',
    'damage dealt to your opponents this turn',
    'the amount of damage dealt to your opponents this turn',
  ],
  parse: DAMAGE_DEALT_TO_OPPONENTS_THIS_TURN,
});

export const DAMAGE_TO_OPPONENTS_AMOUNT_RULES = [AMOUNT_DAMAGE_DEALT_TO_OPPONENTS_THIS_TURN];
