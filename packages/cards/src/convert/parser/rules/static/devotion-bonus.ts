/**
 * Static rule of the From Cute to Brute deck (Altar of the Pantheon): "Your devotion to each color and each combination of colors is increased by one." (CR 700.5: devotion to a
 * color is the number of mana symbols of that color among the mana costs of the permanents a player controls).
 */
import { pattern } from '../../combinators';
import type { IrStatic } from '../../ir/types';
import { defineRule } from '../registry';

const ID = 'static.devotion-bonus';

/**
 * `static.devotion-bonus`: "Your devotion to each color and each combination of colors is increased by one." (CR 700.5, 700.5a). The controller's own devotion, by exactly one:
 * the engine's `devotionBonus`. Not read: another player's devotion, "to each color" without the combinations, another amount ("two", "X"), "decreased", a condition.
 */
export const STATIC_DEVOTION_BONUS = defineRule<IrStatic>({
  id: ID,
  family: 'static',
  leading: ['your'],
  cites: ['CR 700.5 (Devotion)', 'CR 700.5a (Devotion)'],
  examples: ['Your devotion to each color and each combination of colors is increased by one.'],
  rejects: [
    'Your devotion to each color and each combination of colors is increased by one',
    'Your devotion to each color and each combination of colors is increased by two.',
    'Your devotion to each color is increased by one.',
    'Your devotion to each color and each combination of colors is decreased by one.',
    "Each opponent's devotion to each color and each combination of colors is increased by one.",
    'Your devotion to each color and each combination of colors is increased by one as long as you control a God.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /your devotion to each color and each combination of colors is increased by one\./iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const subject = {
      kind: 'noun' as const,
      det: 'you' as const,
      filter: { raw: 'Your' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos + 4 },
      rule: ID,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [{ kind: 'devotionBonus', amount: 1 }],
        span: { start: pos, end: r.pos },
        rule: ID,
      },
      pos: r.pos,
    };
  },
});

export const DEVOTION_BONUS_STATIC_RULES = [STATIC_DEVOTION_BONUS];
