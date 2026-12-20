/**
 * Static statements of plot from the top of the library (Fblthp, Lost on the Range, issue 1148): "The top card of your library has plot. The plot cost is equal to its mana cost." and
 * "You may plot nonland cards from the top of your library." (CR 702.170a, 702.170f). Each is one whole line and one engine `static` ability.
 */
import { literal, sequence } from '../../combinators';
import type { IrNoun, IrStatic, IrStaticEffect } from '../../ir/types';
import { defineRule } from '../registry';

/** One statement of the permanent itself with one effect, over the span the rule read. */
function selfStatement(rule: string, effect: IrStaticEffect, start: number, end: number): IrStatic {
  const subject: IrNoun = {
    kind: 'noun',
    det: 'self',
    filter: { raw: '~' },
    upTo: false,
    plural: false,
    other: false,
    span: { start, end: start },
    rule,
  };
  return { kind: 'static', subject, effects: [effect], span: { start, end }, rule };
}

const TOP_HAS_PLOT = 'static.top-card-has-plot-mana-cost';

/**
 * `static.top-card-has-plot-mana-cost`: "The top card of your library has plot. The plot cost is equal to its mana cost." (CR 702.170a: plot; CR 202.1b, 118.6: a card with no mana cost
 * has an unpayable cost): the engine's `topCardHasPlotOfManaCost`. Not read: another player's library, another cost, the first sentence alone ("has plot" with no cost says nothing to pay).
 */
export const STATIC_TOP_CARD_HAS_PLOT = defineRule<IrStatic>({
  id: TOP_HAS_PLOT,
  family: 'static',
  leading: ['the'],
  cites: ['CR 702.170a (Plot)', 'CR 202.1b (Mana Cost and Color)', 'CR 118.6 (Costs)'],
  examples: ['The top card of your library has plot. The plot cost is equal to its mana cost.'],
  rejects: [
    'The top card of your library has plot. The plot cost is equal to its mana cost',
    'The top card of your library has plot.',
    'The top card of your library has plot. The plot cost is {2}.',
    "The top card of each opponent's library has plot. The plot cost is equal to its mana cost.",
    'The top card of your library has flash.',
    'The top card of your library has plot. The plot cost is equal to its mana value.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('the top card of your library has plot. the plot cost is equal to its mana cost'),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: selfStatement(TOP_HAS_PLOT, { kind: 'topCardHasPlotOfManaCost' }, pos, r.pos),
      pos: r.pos,
    };
  },
});

const PLOT_FROM_TOP = 'static.plot-from-top-of-library';

/**
 * `static.plot-from-top-of-library`: "You may plot nonland cards from the top of your library." (CR 702.170f: an effect may let a plot ability work in another zone than the hand; the card
 * is exiled from that zone): the engine's `plotFromTopOfLibrary`. Not read: "cards" with lands, another zone, another player.
 */
export const STATIC_PLOT_FROM_TOP_OF_LIBRARY = defineRule<IrStatic>({
  id: PLOT_FROM_TOP,
  family: 'static',
  leading: ['you'],
  cites: ['CR 702.170a (Plot)', 'CR 702.170f (Plot)'],
  examples: ['You may plot nonland cards from the top of your library.'],
  rejects: [
    'You may plot nonland cards from the top of your library',
    'You may plot cards from the top of your library.',
    'You may plot nonland cards from your graveyard.',
    "You may plot nonland cards from the top of target player's library.",
    'You may cast nonland cards from the top of your library.',
    'You may plot nonland cards from the top of your library this turn.',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('you may plot nonland cards from the top of your library'),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: selfStatement(PLOT_FROM_TOP, { kind: 'plotFromTopOfLibrary' }, pos, r.pos),
      pos: r.pos,
    };
  },
});

export const PLOT_LIBRARY_STATIC_RULES = [
  STATIC_TOP_CARD_HAS_PLOT,
  STATIC_PLOT_FROM_TOP_OF_LIBRARY,
];
