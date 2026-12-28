/**
 * Effect of the cards that counter a spell, exile it and let their controller cast it later: `effect.counter-exile-cast-while-exiled`.
 */
import { literal, pattern, sequence } from '../../combinators';
import type { IrAmount, IrCost, IrNoun } from '../../ir/types';
import { positiveCount } from '../amount/index';
import { defineRule, family, quietly, spanned } from '../registry';
import { type Clauses, single } from './operands';

/**
 * `effect.counter-exile-cast-while-exiled`: "counter target spell. If that spell is countered this way, exile it instead of putting it into its owner's graveyard. You may cast that card
 * without paying its mana cost for as long as it remains exiled." (CR 701.6a, 614.1a, 118.9, 611.2b, 406.3). Three sentences that `splitSentences` keeps together. The engine's `counter`
 * with `exileInstead`, then a `mayPlay` of the card exiled (cast only, for no mana cost, with no end of its own but the card leaving exile). Not read: a counter with a condition
 * ("unless"), another place for the spell, a cast that costs mana, a cast that has an end ("this turn"), the later sentences alone.
 */
export const EFFECT_COUNTER_EXILE_CAST_WHILE_EXILED = defineRule<Clauses>({
  id: 'effect.counter-exile-cast-while-exiled',
  family: 'effect',
  leading: ['counter'],
  cites: [
    'CR 701.6a (Counter)',
    'CR 614.1a (Replacement Effects)',
    'CR 118.9 (Alternative Costs)',
    'CR 611.2b (Continuous Effects)',
  ],
  examples: [
    "counter target spell. If that spell is countered this way, exile it instead of putting it into its owner's graveyard. You may cast that card without paying its mana cost for as long as it remains exiled",
    "counter target noncreature spell. If that spell is countered this way, exile it instead of putting it into its owner's graveyard. You may cast that card without paying its mana cost for as long as it remains exiled",
  ],
  rejects: [
    "counter target spell. If that spell is countered this way, exile it instead of putting it into its owner's graveyard",
    "counter target spell. If that spell is countered this way, exile it instead of putting it into its owner's graveyard. You may cast that card without paying its mana cost",
    "counter target spell. If that spell is countered this way, exile it instead of putting it into its owner's graveyard. You may cast that card without paying its mana cost this turn",
    "counter target spell. If that spell is countered this way, exile it instead of putting it into its owner's graveyard. You may cast that card by paying {2} for as long as it remains exiled",
    "counter target spell unless its controller pays {1}. If that spell is countered this way, exile it instead of putting it into its owner's graveyard. You may cast that card without paying its mana cost for as long as it remains exiled",
    "counter target spell. If that spell is countered this way, put it into its owner's hand. You may cast that card without paying its mana cost for as long as it remains exiled",
  ],
  parse: single(
    'effect.counter-exile-cast-while-exiled',
    sequence(
      literal('counter '),
      family<IrNoun>('noun', {
        only: ['noun.target-spell'],
      }),
      pattern(
        /\. if that spell is countered this way, exile it instead of putting it into its owner['’]s graveyard\. you may cast that card without paying its mana cost for as long as it remains exiled(?![\p{L}\p{N}])/iu,
      ),
    ),
    ([, objects]) => ({ verb: 'counterExileCastWhileExiled', args: { objects } }),
  ),
});

/**
 * `effect.counter-exile-time-counters`: "counter target spell. If the spell is countered this way, exile it with three time counters on it instead of putting it into its owner's graveyard. If it
 * doesn't have suspend, it gains suspend." (Delay; CR 701.6a, 614.1a, 122.1, 702.62a). The engine's `counter` with `exileInstead`, then the counters and suspend on the card exiled. Not read:
 * another counter, a count that is not a whole number, a sentence without the suspend clause.
 */
export const EFFECT_COUNTER_EXILE_TIME_SUSPEND = defineRule<Clauses>({
  id: 'effect.counter-exile-time-counters',
  family: 'effect',
  leading: ['counter'],
  cites: [
    'CR 701.6a (Counter)',
    'CR 614.1a (Replacement Effects)',
    'CR 122.1 (Counters)',
    'CR 702.62a (Suspend)',
  ],
  examples: [
    "counter target spell. If the spell is countered this way, exile it with three time counters on it instead of putting it into its owner's graveyard. If it doesn't have suspend, it gains suspend",
  ],
  rejects: [
    "counter target spell. If the spell is countered this way, exile it with three time counters on it instead of putting it into its owner's graveyard",
    "counter target spell. If the spell is countered this way, exile it with three charge counters on it instead of putting it into its owner's graveyard. If it doesn't have suspend, it gains suspend",
    'counter target spell',
  ],
  parse: single(
    'effect.counter-exile-time-counters',
    sequence(
      literal('counter '),
      family<IrNoun>('noun', {
        only: ['noun.target-spell'],
      }),
      literal('. if the spell is countered this way, exile it with '),
      spanned(positiveCount),
      spanned(
        pattern(
          /\s*time counters? on it instead of putting it into its owner['’]s graveyard\. if it doesn['’]t have suspend, it gains suspend(?![\p{L}\p{N}])/iu,
        ),
      ),
    ),
    ([, objects, , count]) => {
      const amount: IrAmount = { kind: 'number', value: count.value, span: count.span };
      return { verb: 'counterExileTimeSuspend', args: { objects, count: amount } };
    },
  ),
});

/**
 * `effect.counter-exile-instead`: "counter target noncreature spell. If that spell is countered this way, exile it instead of putting it into its owner's graveyard." (Force of Negation,
 * CR 701.6a, 614.1a). Two sentences that `splitSentences` keeps together. The engine's `counter` with `exileInstead`. Not read: a counter with a condition ("unless"), another place
 * for the spell, no second sentence, a third sentence (`effect.counter-exile-cast-while-exiled`).
 */
export const EFFECT_COUNTER_EXILE_INSTEAD = defineRule<Clauses>({
  id: 'effect.counter-exile-instead',
  family: 'effect',
  leading: ['counter'],
  cites: ['CR 701.6a (Counter)', 'CR 614.1a (Replacement Effects)'],
  examples: [
    "counter target noncreature spell. If that spell is countered this way, exile it instead of putting it into its owner's graveyard",
    "counter target spell. If that spell is countered this way, exile it instead of putting it into its owner's graveyard",
  ],
  rejects: [
    'counter target noncreature spell',
    "counter target spell. If that spell is countered this way, exile it instead of putting it into its owner's graveyard. You may cast that card without paying its mana cost for as long as it remains exiled",
    "counter target spell unless its controller pays {1}. If that spell is countered this way, exile it instead of putting it into its owner's graveyard",
    "counter target spell. If that spell is countered this way, put it into its owner's hand",
  ],
  parse: single(
    'effect.counter-exile-instead',
    sequence(
      literal('counter '),
      family<IrNoun>('noun', {
        only: ['noun.target-spell'],
      }),
      pattern(
        /\. if that spell is countered this way, exile it instead of putting it into its owner['’]s graveyard(?![\p{L}\p{N}])/iu,
      ),
    ),
    ([, objects]) => ({ verb: 'counterExileInstead', args: { objects } }),
  ),
});

/**
 * `effect.counter-bottom-instead`: "counter target spell. If that spell is countered this way, put it on the bottom of its owner's library instead of into that player's graveyard."
 * (Spell Crumple; CR 701.6a, 614.1a). Two sentences that `splitSentences` keeps together. The engine's `counter` with `bottomInstead`. Not read: a counter with a condition
 * ("unless"), the top or a shuffle, another end of the sentence.
 */
export const EFFECT_COUNTER_BOTTOM_INSTEAD = defineRule<Clauses>({
  id: 'effect.counter-bottom-instead',
  family: 'effect',
  leading: ['counter'],
  cites: ['CR 701.6a (Counter)', 'CR 614.1a (Replacement Effects)'],
  examples: [
    "counter target spell. If that spell is countered this way, put it on the bottom of its owner's library instead of into that player's graveyard",
  ],
  rejects: [
    'counter target spell',
    "counter target spell. If that spell is countered this way, put it on top of its owner's library instead of into that player's graveyard",
    "counter target spell unless its controller pays {1}. If that spell is countered this way, put it on the bottom of its owner's library instead of into that player's graveyard",
    "counter target spell. If that spell is countered this way, put it on the bottom of its owner's library",
  ],
  parse: single(
    'effect.counter-bottom-instead',
    sequence(
      literal('counter '),
      family<IrNoun>('noun', {
        only: ['noun.target-spell'],
      }),
      pattern(
        /\. if that spell is countered this way, put it on the bottom of its owner['’]s library instead of into that player['’]s graveyard(?![\p{L}\p{N}])/iu,
      ),
    ),
    ([, objects]) => ({ verb: 'counterBottomInstead', args: { objects } }),
  ),
});

/**
 * `effect.counter-top-or-bottom-instead`: "counter target spell. If that spell is countered this way, put that card on your choice of the top or bottom of its owner's library
 * instead of into that player's graveyard." (Hinder; CR 701.6a, 614.1a, 608.2d). The engine's `counter` with `topOrBottomInstead`. Not read: a counter with a condition, a choice
 * of another player, a shuffle.
 */
export const EFFECT_COUNTER_TOP_OR_BOTTOM_INSTEAD = defineRule<Clauses>({
  id: 'effect.counter-top-or-bottom-instead',
  family: 'effect',
  leading: ['counter'],
  cites: ['CR 701.6a (Counter)', 'CR 614.1a (Replacement Effects)'],
  examples: [
    "counter target spell. If that spell is countered this way, put that card on your choice of the top or bottom of its owner's library instead of into that player's graveyard",
  ],
  rejects: [
    'counter target spell',
    "counter target spell. If that spell is countered this way, put that card on its owner's choice of the top or bottom of their library instead of into that player's graveyard",
    "counter target spell. If that spell is countered this way, put that card on your choice of the top or bottom of its owner's library",
    "counter target spell unless its controller pays {1}. If that spell is countered this way, put that card on your choice of the top or bottom of its owner's library instead of into that player's graveyard",
  ],
  parse: single(
    'effect.counter-top-or-bottom-instead',
    sequence(
      literal('counter '),
      family<IrNoun>('noun', {
        only: ['noun.target-spell'],
      }),
      pattern(
        /\. if that spell is countered this way, put that card on your choice of the top or bottom of its owner['’]s library instead of into that player['’]s graveyard(?![\p{L}\p{N}])/iu,
      ),
    ),
    ([, objects]) => ({ verb: 'counterTopOrBottomInstead', args: { objects } }),
  ),
});

/**
 * `effect.counter-top-instead`: "counter target spell. If that spell is countered this way, put it on top of its owner's library instead of into that player's graveyard." (Memory Lapse,
 * Lapse of Certainty; CR 701.6a, 614.1a). Two sentences that `splitSentences` keeps together. The engine's `counter` with `topInstead`. Not read: a counter with a condition ("unless"),
 * the bottom or a shuffle, another end of the sentence.
 */
export const EFFECT_COUNTER_TOP_INSTEAD = defineRule<Clauses>({
  id: 'effect.counter-top-instead',
  family: 'effect',
  leading: ['counter'],
  cites: ['CR 701.6a (Counter)', 'CR 614.1a (Replacement Effects)'],
  examples: [
    "counter target spell. If that spell is countered this way, put it on top of its owner's library instead of into that player's graveyard",
  ],
  rejects: [
    'counter target spell',
    "counter target spell. If that spell is countered this way, put it on the bottom of its owner's library instead of into that player's graveyard",
    "counter target spell unless its controller pays {1}. If that spell is countered this way, put it on top of its owner's library instead of into that player's graveyard",
    "counter target spell. If that spell is countered this way, put it on top of its owner's library",
  ],
  parse: single(
    'effect.counter-top-instead',
    sequence(
      literal('counter '),
      family<IrNoun>('noun', {
        only: ['noun.target-spell'],
      }),
      pattern(
        /\. if that spell is countered this way, put it on top of its owner['’]s library instead of into that player['’]s graveyard(?![\p{L}\p{N}])/iu,
      ),
    ),
    ([, objects]) => ({ verb: 'counterTopInstead', args: { objects } }),
  ),
});

/**
 * `effect.counter-hand-instead`: "counter target spell. If that spell is countered this way, put it into its owner's hand instead of into that player's graveyard." (Remand; CR 701.6a,
 * 614.1a). Two sentences that `splitSentences` keeps together. The engine's `counter` with `handInstead`. Not read: a counter with a condition ("unless"), your own hand, another end of the
 * sentence.
 */
export const EFFECT_COUNTER_HAND_INSTEAD = defineRule<Clauses>({
  id: 'effect.counter-hand-instead',
  family: 'effect',
  leading: ['counter'],
  cites: ['CR 701.6a (Counter)', 'CR 614.1a (Replacement Effects)'],
  examples: [
    "counter target spell. If that spell is countered this way, put it into its owner's hand instead of into that player's graveyard",
  ],
  rejects: [
    'counter target spell',
    "counter target spell. If that spell is countered this way, put it into your hand instead of into that player's graveyard",
    "counter target spell unless its controller pays {1}. If that spell is countered this way, put it into its owner's hand instead of into that player's graveyard",
    "counter target spell. If that spell is countered this way, put it into its owner's hand",
  ],
  parse: single(
    'effect.counter-hand-instead',
    sequence(
      literal('counter '),
      family<IrNoun>('noun', {
        only: ['noun.target-spell'],
      }),
      pattern(
        /\. if that spell is countered this way, put it into its owner['’]s hand instead of into that player['’]s graveyard(?![\p{L}\p{N}])/iu,
      ),
    ),
    ([, objects]) => ({ verb: 'counterHandInstead', args: { objects } }),
  ),
});

/**
 * `effect.counter-unless-exile-instead`: "counter target spell unless its controller pays {4}. If that spell is countered this way, exile it instead of putting it into its owner's graveyard."
 * (Spell Shrivel, Reject, No More Lies; CR 701.6a, 614.1a, 118.12a). Two sentences that `splitSentences` keeps together. The engine's `counterUnlessPays` with `exileInstead`. Not read: another
 * payer, a payment other than mana, a rider that is not the exile, another end of the sentence.
 */
export const EFFECT_COUNTER_UNLESS_EXILE_INSTEAD = defineRule<Clauses>({
  id: 'effect.counter-unless-exile-instead',
  family: 'effect',
  leading: ['counter'],
  cites: [
    'CR 701.6a (Counter)',
    'CR 614.1a (Replacement Effects)',
    'CR 118.12a (Costs)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    "counter target spell unless its controller pays {4}. If that spell is countered this way, exile it instead of putting it into its owner's graveyard",
    "counter target creature or planeswalker spell unless its controller pays {3}. If that spell is countered this way, exile it instead of putting it into its owner's graveyard",
  ],
  rejects: [
    "counter target spell. If that spell is countered this way, exile it instead of putting it into its owner's graveyard",
    "counter target spell unless its controller pays {X}. If that spell is countered this way, exile it instead of putting it into its owner's graveyard",
    "counter target spell unless that player pays {4}. If that spell is countered this way, exile it instead of putting it into its owner's graveyard",
    "counter target spell unless its controller pays 2 life. If that spell is countered this way, exile it instead of putting it into its owner's graveyard",
    'counter target spell unless its controller pays {4}',
    "counter target spell unless its controller pays {4}. If that spell is countered this way, put it on top of its owner's library instead of into that player's graveyard",
  ],
  parse: single(
    'effect.counter-unless-exile-instead',
    sequence(
      literal('counter '),
      family<IrNoun>('noun', {
        only: ['noun.target-spell'],
      }),
      literal(' unless its controller pays '),
      spanned(family<IrCost>('cost', { only: ['cost.mana'] })),
      pattern(
        /\. if that spell is countered this way, exile it instead of putting it into its owner['’]s graveyard(?![\p{L}\p{N}])/iu,
      ),
    ),
    ([, objects, , cost]) => ({
      verb: 'counterUnlessPaysExileInstead',
      args: {
        objects,
        cost: {
          kind: 'costList',
          costs: [cost.value],
          span: cost.span,
          rule: 'effect.counter-unless-exile-instead',
        },
      },
    }),
  ),
});

/**
 * `effect.flip-for-spell-control`: "choose target spell, then flip a coin. If you win the flip, gain control of that spell and you may choose new targets for it. If you lose the flip,
 * counter that spell." (Invert Polarity; CR 705.2, 112.2, 115.7d, 701.6a). Three sentences that `splitSentences` keeps together. Not read: another result of either flip, a different noun.
 */
export const EFFECT_FLIP_FOR_SPELL_CONTROL = defineRule<Clauses>({
  id: 'effect.flip-for-spell-control',
  family: 'effect',
  leading: ['choose'],
  cites: [
    'CR 705.2 (Flipping a Coin)',
    'CR 112.2 (Spells)',
    'CR 115.7d (Targets)',
    'CR 701.6a (Counter)',
  ],
  examples: [
    'choose target spell, then flip a coin. If you win the flip, gain control of that spell and you may choose new targets for it. If you lose the flip, counter that spell',
  ],
  rejects: [
    'choose target spell, then flip a coin. If you win the flip, gain control of that spell. If you lose the flip, counter that spell',
    'choose target spell, then flip a coin. If you win the flip, gain control of that spell and you may choose new targets for it',
    'choose target spell, then flip a coin',
  ],
  parse: single(
    'effect.flip-for-spell-control',
    sequence(
      literal('choose '),
      family<IrNoun>('noun', {
        only: ['noun.target-spell'],
      }),
      pattern(
        /, then flip a coin\. if you win the flip, gain control of that spell and you may choose new targets for it\. if you lose the flip, counter that spell(?![\p{L}\p{N}])/iu,
      ),
    ),
    ([, objects]) => ({ verb: 'flipForSpellControl', args: { objects } }),
  ),
});

export const COUNTER_EXILE_CAST_WHILE_EXILED_EFFECT_RULES = [
  EFFECT_COUNTER_BOTTOM_INSTEAD,
  EFFECT_COUNTER_TOP_OR_BOTTOM_INSTEAD,
  EFFECT_COUNTER_TOP_INSTEAD,
  EFFECT_COUNTER_HAND_INSTEAD,
  EFFECT_COUNTER_UNLESS_EXILE_INSTEAD,
  EFFECT_COUNTER_EXILE_CAST_WHILE_EXILED,
  EFFECT_COUNTER_EXILE_TIME_SUSPEND,
  EFFECT_COUNTER_EXILE_INSTEAD,
  EFFECT_FLIP_FOR_SPELL_CONTROL,
].map(quietly);
