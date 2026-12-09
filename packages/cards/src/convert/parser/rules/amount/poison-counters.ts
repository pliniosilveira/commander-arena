/**
 * Amounts of poison counters (Corrupting Influence deck, group 1): "for each poison counter your opponents have" (Mycosynth Fiend, Vishgraz, Phyrexian Swarmlord) and "for each poison
 * counter its controller has" (Phyresis Outbreak). The engine's `opponentsPoisonCounters` and `affectedControllerPoison` (CR 122.1, 102.2, 608.2c, 611.3a).
 */
import { pattern } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { defineRule } from '../registry';

/**
 * `amount.for-each-opponents-poison`: "for each poison counter your opponents have" (CR 122.1, 102.2): the poison counters the opponents still in the game have between them, counted as the
 * amount is read (a static ability reads it continuously, CR 611.3a). The engine's `opponentsPoisonCounters`. Not read: "an opponent has" (one player), "you have", another kind of
 * counter, the singular "opponent", "for each opponent with a poison counter".
 */
export const AMOUNT_FOR_EACH_OPPONENTS_POISON = defineRule<IrAmount>({
  id: 'amount.for-each-opponents-poison',
  family: 'amount',
  leading: ['for'],
  cites: [
    'CR 122.1 (Counters)',
    'CR 102.2 (Players)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 611.3a (Continuous Effects)',
  ],
  examples: ['for each poison counter your opponents have'],
  rejects: [
    'for each poison counter an opponent has',
    'for each poison counter you have',
    'for each poison counter your opponent has',
    'for each poison counters your opponents have',
    'for each experience counter your opponents have',
    'for each opponent with a poison counter',
    'for each poison counter your opponents',
    'each poison counter your opponents have',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/for each poison counter your opponents have(?![\p{L}\p{N}'’])/iu)(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: { kind: 'opponentsPoison', span: { start: pos, end: r.pos } },
      pos: r.pos,
    };
  },
});

/**
 * `amount.for-each-its-controller-poison`: "for each poison counter its controller has" (CR 122.1, 611.2c): the poison counters the controller of each object the effect affects has as it
 * resolves, each object its own. The engine's `affectedControllerPoison`, read by a pump effect's count only. Not read: "their controller", "you have", "that player has", another counter.
 */
export const AMOUNT_FOR_EACH_ITS_CONTROLLER_POISON = defineRule<IrAmount>({
  id: 'amount.for-each-its-controller-poison',
  family: 'amount',
  leading: ['for'],
  cites: ['CR 122.1 (Counters)', 'CR 611.2c (Continuous Effects)'],
  examples: ['for each poison counter its controller has'],
  rejects: [
    'for each poison counter their controller has',
    'for each poison counter you have',
    'for each poison counter that player has',
    'for each poison counters its controller has',
    'for each energy counter its controller has',
    'for each poison counter its owner has',
    'for each poison counter its controller',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/for each poison counter its controller has(?![\p{L}\p{N}'’])/iu)(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: { kind: 'affectedControllerPoison', span: { start: pos, end: r.pos } },
      pos: r.pos,
    };
  },
});

export const POISON_COUNTERS_AMOUNT_RULES = [
  AMOUNT_FOR_EACH_OPPONENTS_POISON,
  AMOUNT_FOR_EACH_ITS_CONTROLLER_POISON,
];
