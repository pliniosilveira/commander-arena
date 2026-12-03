/**
 * Effect rule of Nihiloor (Dungeons of Death deck, issue 184): "For each opponent, tap up to one untapped creature you control. When you do, gain control of target creature that player
 * controls with power less than or equal to the tapped creature's power for as long as you control ~." The two sentences are one instruction (`segment.ts` joins them): "that player" and
 * "the tapped creature" of the reflexive ability are those of each choice of the first.
 */
import { pattern } from '../../combinators';
import { defineRule, quietly } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.tap-for-each-opponent';

/**
 * `effect.tap-for-each-opponent` (CR 603.12, 608.2d, 701.26a, 613.1b, 611.2b; rulings 2021-07-23): for each opponent the controller chooses up to one untapped creature they control, taps
 * them all at once, and one reflexive ability for each creature tapped gains control of a creature that opponent controls with power no more than the tapped creature's, for as long as
 * the controller controls the permanent with the ability. The engine's `tapForEachOpponent`. Not read: another permanent, another number, another duration, "target opponent".
 */
export const EFFECT_TAP_FOR_EACH_OPPONENT = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 603.12 (Handling Triggered Abilities)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 701.26a (Tap and Untap)',
    'CR 613.1b (Interaction of Continuous Effects)',
    'CR 611.2b (Continuous Effects)',
  ],
  examples: [
    "for each opponent, tap up to one untapped creature you control. When you do, gain control of target creature that player controls with power less than or equal to the tapped creature's power for as long as you control ~",
  ],
  rejects: [
    'for each opponent, tap up to one untapped creature you control',
    "for each opponent, tap up to two untapped creatures you control. When you do, gain control of target creature that player controls with power less than or equal to the tapped creature's power for as long as you control ~",
    "for each opponent, tap up to one untapped creature you control. When you do, gain control of target creature that player controls with power less than or equal to the tapped creature's power until end of turn",
    "for each player, tap up to one untapped creature you control. When you do, gain control of target creature that player controls with power less than or equal to the tapped creature's power for as long as you control ~",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /for each opponent, tap up to one untapped creature you control\. when you do, gain control of target creature that player controls with power less than or equal to the tapped creature['’]s power for as long as you control ~(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    return { ok: true, value: [makeClause(ID, 'tapForEachOpponent', {}, span)], pos: r.pos };
  },
});

export const TAP_FOR_EACH_OPPONENT_EFFECT_RULES = [EFFECT_TAP_FOR_EACH_OPPONENT].map(quietly);
