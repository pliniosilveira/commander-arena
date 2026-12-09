/**
 * Effect rule of Ixhel, Scion of Atraxa: the sentence that lets the controller look at the cards the instruction before it exiled face down, play them and spend mana as though it were
 * mana of any color to cast them. The lowering is `lower.may-play` in `lower/dragons.ts` (`mayPlay`).
 */
import { pattern } from '../../combinators';
import type { IrDuration } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, quietly, spanned } from '../registry';
import { flag } from './dragons';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.may-look-and-play-those-any-color';

/**
 * `effect.may-look-and-play-those-any-color`: "you may look at and play those cards for as long as they remain exiled, and you may spend mana as though it were mana of any color to cast
 * those spells" (Ixhel, Scion of Atraxa; CR 406.3, 601.2, 305.1, 609.4b, 611.2b): the controller may look at the cards the instruction before it exiled face down, play the lands and cast
 * the spells among them for as long as they stay in exile, and pay for those spells with mana of any color. The engine's `mayPlay` of `moved` with `whileExiled`, `lookAt` and
 * `anyManaColor`. The cards are those of the exile before it, which the lowering requires. Not read: "cast", "may play" alone (the cards would stay hidden), "that card", another length,
 * "any type", a trailing instruction.
 */
export const EFFECT_MAY_LOOK_AND_PLAY_THOSE_ANY_COLOR = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['you', 'look'],
  cites: [
    'CR 406.3 (Exile)',
    'CR 601.2 (Casting Spells)',
    'CR 305.1 (Lands)',
    'CR 609.4b (Effects That Modify Cost)',
    'CR 611.2b (Continuous Effects)',
  ],
  examples: [
    'you may look at and play those cards for as long as they remain exiled, and you may spend mana as though it were mana of any color to cast those spells',
    'look at and play those cards for as long as they remain exiled, and you may spend mana as though it were mana of any color to cast those spells',
  ],
  rejects: [
    'you may look at and play those cards for as long as they remain exiled',
    'you may look at and cast those cards for as long as they remain exiled, and you may spend mana as though it were mana of any color to cast those spells',
    'you may play those cards for as long as they remain exiled, and you may spend mana as though it were mana of any color to cast those spells',
    'you may look at and play those cards this turn, and you may spend mana as though it were mana of any color to cast those spells',
    'you may look at and play those cards for as long as they remain exiled, and you may spend mana as though it were mana of any type to cast those spells',
    'you may look at and play that card for as long as it remains exiled, and you may spend mana as though it were mana of any color to cast that spell',
    'you may look at and play those cards for as long as they remain exiled, and you may spend mana as though it were mana of any color to cast those spells and draw a card',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `(?:you may )?look at and play those cards for as long as they remain exiled, and you may spend mana as though it were mana of any color to cast those spells${BOUNDARY}(?!,| and\\b| then\\b)`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const { span } = r.value;
    const duration: IrDuration = { kind: 'duration', scope: 'whileExiled', span, rule: ID };
    return {
      ok: true,
      value: [
        {
          ...makeClause(
            ID,
            'mayPlay',
            { lookAt: flag(ID, true, span), anyManaColor: flag(ID, true, span) },
            span,
          ),
          duration,
        },
      ],
      pos: r.pos,
    };
  },
});

/** Tried first: it starts like `effect.may-look-and-play`. */
export const IXHEL_EFFECT_RULES = [EFFECT_MAY_LOOK_AND_PLAY_THOSE_ANY_COLOR].map(quietly);
