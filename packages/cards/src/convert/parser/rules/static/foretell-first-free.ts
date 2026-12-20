/**
 * Static statements about the special action of foretelling (CR 702.143a, 116.2h): Ranar the Ever-Watchful's "The first card you foretell each turn costs {0} to foretell." (CR 118.9) and
 * Cosmos Charger's "Foretelling cards from your hand costs {1} less and can be done on any player's turn." (CR 118.7a).
 */
import { literal, pattern, sequence } from '../../combinators';
import type { IrNoun, IrStatic } from '../../ir/types';
import { defineRule } from '../registry';

/**
 * `static.first-foretell-free`: "The first card you foretell each turn costs {0} to foretell." (CR 702.143a: foretelling is the special action of paying {2} to exile a card with
 * foretell from the hand face down; CR 116.2h). A static ability of a permanent that makes the first card its controller foretells in a turn cost nothing: the engine's
 * `firstForetellFree`. Only {0}, only "the first card you foretell each turn". Not read: another amount, "second", "less", "more", an opponent's cards, "this turn", a count after it.
 */
export const STATIC_FIRST_FORETELL_FREE = defineRule<IrStatic>({
  id: 'static.first-foretell-free',
  family: 'static',
  leading: ['the'],
  cites: ['CR 702.143a (Foretell)', 'CR 116.2h (Special Actions)'],
  examples: ['The first card you foretell each turn costs {0} to foretell.'],
  rejects: [
    'The first card you foretell each turn costs {0} to foretell',
    'The first card you foretell each turn costs {1} to foretell.',
    'The first card you foretell each turn costs {2} less to foretell.',
    'The second card you foretell each turn costs {0} to foretell.',
    'The first card you foretell this turn costs {0} to foretell.',
    'The first card an opponent foretells each turn costs {0} to foretell.',
    'The first card you foretell each turn costs {0} to cast.',
    'The first card you foretell each turn costs {0} to foretell and you draw a card.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.first-foretell-free';
    const r = sequence(
      literal('the first card you foretell each turn costs {0} to foretell'),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const subject: IrNoun = {
      kind: 'noun',
      det: 'self',
      filter: { raw: '~' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos },
      rule: id,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [{ kind: 'firstForetellFree' }],
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/**
 * `static.foretell-action-boost`: "Foretelling cards from your hand costs {1} less and can be done on any player's turn." (CR 702.143a, 116.2h, 118.7a). A static ability of a permanent that
 * takes generic mana off the {2} of the foretell action of its controller and lets them take the action any time they have priority: the engine's `foretellActionBoost`. Whole numbers of
 * generic mana only, and both halves together. Not read: one half alone, colored mana, "{X}", "{0}", "more", another zone, cards of another player, a count after it.
 */
export const STATIC_FORETELL_ACTION_BOOST = defineRule<IrStatic>({
  id: 'static.foretell-action-boost',
  family: 'static',
  leading: ['foretelling'],
  cites: ['CR 702.143a (Foretell)', 'CR 116.2h (Special Actions)', 'CR 118.7a (Costs)'],
  examples: [
    "Foretelling cards from your hand costs {1} less and can be done on any player's turn.",
    "Foretelling cards from your hand costs {2} less and can be done on any player's turn.",
  ],
  rejects: [
    "Foretelling cards from your hand costs {1} less and can be done on any player's turn",
    'Foretelling cards from your hand costs {1} less.',
    "Foretelling cards from your hand can be done on any player's turn.",
    "Foretelling cards from your hand costs {R} less and can be done on any player's turn.",
    "Foretelling cards from your hand costs {X} less and can be done on any player's turn.",
    "Foretelling cards from your hand costs {0} less and can be done on any player's turn.",
    "Foretelling cards from your hand costs {1} more and can be done on any player's turn.",
    "Foretelling cards from your graveyard costs {1} less and can be done on any player's turn.",
    "Foretelling cards costs {1} less and can be done on any player's turn.",
  ],
  parse: (ctx, pos) => {
    const id = 'static.foretell-action-boost';
    const r = sequence(
      literal('foretelling cards from your hand costs '),
      pattern(/\{([1-9]\d*)\}/),
      literal(" less and can be done on any player's turn"),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const subject: IrNoun = {
      kind: 'noun',
      det: 'self',
      filter: { raw: '~' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos },
      rule: id,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [{ kind: 'foretellActionBoost', amount: Number(r.value[1][1]) }],
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

export const FORETELL_FIRST_FREE_STATIC_RULES = [
  STATIC_FIRST_FORETELL_FREE,
  STATIC_FORETELL_ACTION_BOOST,
];
