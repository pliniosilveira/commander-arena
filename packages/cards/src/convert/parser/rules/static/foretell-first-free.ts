/**
 * Static statement of Ranar the Ever-Watchful: "The first card you foretell each turn costs {0} to foretell." (CR 702.143a, 116.2h, 118.9).
 */
import { literal, sequence } from '../../combinators';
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

export const FORETELL_FIRST_FREE_STATIC_RULES = [STATIC_FIRST_FORETELL_FREE];
