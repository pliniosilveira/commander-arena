/**
 * Amounts of rad counters (CR 122.1i, 728.1): "for each rad counter you have" (Mariposa Military Base) and "the total number of rad counters among players" (Vault 12: The Necropolis).
 * The engine's `radCounters`, of you or of each player.
 */
import { map, pattern } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { defineRule, spanned } from '../registry';

/** "the total number of rad counters among players", "the number of rad counters you have": the words, also a value of `amount.where-x` and `amount.equal-to`. */
export const RAD_COUNTERS_VALUE = map(
  spanned(
    pattern(
      /the (?:total )?number of rad counters (?:(you) have|among (players))(?![\p{L}\p{N}'’])/iu,
    ),
  ),
  ({ value, span }): IrAmount => ({
    kind: 'radCounters',
    players: value[1] !== undefined ? 'you' : 'eachPlayer',
    span,
  }),
);

/**
 * `amount.for-each-rad-counter`: "for each rad counter you have" (Mariposa Military Base; CR 122.1i, 728.1, 601.2f: counted as the cost of the ability is determined). The engine's `radCounters`
 * of you. Not read: another player's counters, another kind of counter, the plural, "on", a missing "you have".
 */
export const AMOUNT_FOR_EACH_RAD_COUNTER = defineRule<IrAmount>({
  id: 'amount.for-each-rad-counter',
  family: 'amount',
  leading: ['for'],
  cites: [
    'CR 122.1i (Counters)',
    'CR 728.1 (Rad Counters)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: ['for each rad counter you have', 'For each rad counter you have'],
  rejects: [
    'for each rad counter an opponent has',
    'for each rad counters you have',
    'for each poison counter you have',
    'for each rad counter',
    'for each rad counter on it',
    'each rad counter you have',
    'for each rad counter among players',
  ],
  parse: map(
    spanned(pattern(/for each rad counter you have(?![\p{L}\p{N}'’])/iu)),
    ({ span }): IrAmount => ({ kind: 'radCounters', players: 'you', span }),
  ),
});

/**
 * `amount.rad-counters`: "the number of rad counters you have", "the total number of rad counters among players" (CR 122.1i, 728.1, 608.2c: read as the instruction runs, the counters of every
 * player still in the game added up). The engine's `radCounters`. Not read: "among opponents", "among players" without "the total number of", a singular, another kind of counter.
 */
export const AMOUNT_RAD_COUNTERS = defineRule<IrAmount>({
  id: 'amount.rad-counters',
  family: 'amount',
  leading: ['the'],
  cites: [
    'CR 122.1i (Counters)',
    'CR 728.1 (Rad Counters)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    'the total number of rad counters among players',
    'the number of rad counters you have',
    'The total number of rad counters among players',
  ],
  rejects: [
    'the total number of rad counters among opponents',
    'the number of rad counters among players and',
    'the total number of rad counter among players',
    'the total number of poison counters among players',
    'the number of rad counters an opponent has',
    'the number of rad counters',
    'total number of rad counters among players',
    'the number of rad counters among players in',
  ],
  parse: RAD_COUNTERS_VALUE,
});

export const RAD_AMOUNT_RULES = [AMOUNT_FOR_EACH_RAD_COUNTER, AMOUNT_RAD_COUNTERS];
