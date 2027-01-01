/**
 * Static rule of the Peace Offering deck (Twenty-Toed Toad): "Your maximum hand size is twenty." (CR 402.2: a player's maximum hand size is normally seven; CR 514.1: the active
 * player discards down to it in the cleanup step).
 */
import { pattern } from '../../combinators';
import type { IrStatic } from '../../ir/types';
import { quantity } from '../amount/index';
import { defineRule } from '../registry';

/**
 * `static.maximum-hand-size`: "Your maximum hand size is twenty." (CR 402.2, 514.1; CR 613.11: with "You have no maximum hand size" the later effect decides, which the engine's
 * `maximumHandSize` works out). The controller's own maximum, a whole number. Not read: another player's ("Each opponent's maximum hand size"), a change by an amount ("is reduced by
 * one", "is increased by two"), a condition, "no maximum hand size" (`static.no-maximum-hand-size`).
 */
export const STATIC_MAXIMUM_HAND_SIZE = defineRule<IrStatic>({
  id: 'static.maximum-hand-size',
  family: 'static',
  leading: ['your'],
  cites: [
    'CR 402.2 (Hand)',
    'CR 514.1 (Cleanup Step)',
    'CR 613.11 (Interaction of Continuous Effects)',
  ],
  examples: ['Your maximum hand size is twenty.', 'Your maximum hand size is 10.'],
  rejects: [
    'Your maximum hand size is twenty',
    'Your maximum hand size is reduced by one.',
    'Your maximum hand size is increased by two.',
    "Each opponent's maximum hand size is twenty.",
    'Your maximum hand size is twenty as long as you control a Frog.',
    'Your maximum hand size is X.',
  ],
  parse: (ctx, pos) => {
    const head = pattern(/your maximum hand size is /iu)(ctx, pos);
    if (!head.ok) return head;
    const size = quantity(ctx, head.pos);
    if (!size.ok) return size;
    const end = pattern(/\./u)(ctx, size.pos);
    if (!end.ok) return end;
    const subject = {
      kind: 'noun' as const,
      det: 'you' as const,
      filter: { raw: 'Your' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos + 4 },
      rule: 'static.maximum-hand-size',
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [{ kind: 'maxHandSize', size: size.value }],
        span: { start: pos, end: end.pos },
        rule: 'static.maximum-hand-size',
      },
      pos: end.pos,
    };
  },
});

/**
 * `static.opponents-maximum-hand-size-reduced`: "Each opponent's maximum hand size is reduced by seven." (Jin-Gitaxias, Core Augur; CR 402.2, 514.1, 613.11). Each opponent of the
 * controller, a whole number of cards. Not read: a reduction of the controller's own or of every player, an increase, "one less for each", a condition and a missing period.
 */
export const STATIC_OPPONENTS_MAXIMUM_HAND_SIZE_REDUCED = defineRule<IrStatic>({
  id: 'static.opponents-maximum-hand-size-reduced',
  family: 'static',
  leading: ['each'],
  cites: [
    'CR 402.2 (Hand)',
    'CR 514.1 (Cleanup Step)',
    'CR 613.11 (Interaction of Continuous Effects)',
  ],
  examples: [
    "Each opponent's maximum hand size is reduced by seven.",
    'Each opponent’s maximum hand size is reduced by 2.',
  ],
  rejects: [
    "Each opponent's maximum hand size is reduced by seven",
    "Each player's maximum hand size is reduced by seven.",
    'Your maximum hand size is reduced by seven.',
    "Each opponent's maximum hand size is increased by two.",
    "Each opponent's maximum hand size is reduced by X.",
    "Each opponent's maximum hand size is reduced by one for each card you own.",
  ],
  parse: (ctx, pos) => {
    const head = pattern(/each opponent['’]s maximum hand size is reduced by /iu)(ctx, pos);
    if (!head.ok) return head;
    const amount = quantity(ctx, head.pos);
    if (!amount.ok) return amount;
    const end = pattern(/\./u)(ctx, amount.pos);
    if (!end.ok) return end;
    const subject = {
      kind: 'noun' as const,
      det: 'you' as const,
      filter: { raw: 'Each' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos + 4 },
      rule: 'static.opponents-maximum-hand-size-reduced',
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [{ kind: 'opponentsMaxHandSizeReduced', amount: amount.value }],
        span: { start: pos, end: end.pos },
        rule: 'static.opponents-maximum-hand-size-reduced',
      },
      pos: end.pos,
    };
  },
});

/**
 * `static.maximum-hand-size-reduced`: "Your maximum hand size is reduced by three." (Thought Eater, Thought Nibbler, Thought Devourer; CR 402.2, 514.1, 613.11). The controller's own
 * maximum, a whole number of cards smaller. Not read: another player's, an increase, a set size ("is twenty"), X, "for each", a condition and a missing period.
 */
export const STATIC_MAXIMUM_HAND_SIZE_REDUCED = defineRule<IrStatic>({
  id: 'static.maximum-hand-size-reduced',
  family: 'static',
  leading: ['your'],
  cites: [
    'CR 402.2 (Hand)',
    'CR 514.1 (Cleanup Step)',
    'CR 613.11 (Interaction of Continuous Effects)',
  ],
  examples: [
    'Your maximum hand size is reduced by three.',
    'Your maximum hand size is reduced by 2.',
  ],
  rejects: [
    'Your maximum hand size is reduced by three',
    "Each opponent's maximum hand size is reduced by three.",
    'Your maximum hand size is increased by two.',
    'Your maximum hand size is twenty.',
    'Your maximum hand size is reduced by X.',
    'Your maximum hand size is reduced by one for each card you own.',
    'Your maximum hand size is reduced by three as long as you control a Frog.',
  ],
  parse: (ctx, pos) => {
    const head = pattern(/your maximum hand size is reduced by /iu)(ctx, pos);
    if (!head.ok) return head;
    const amount = quantity(ctx, head.pos);
    if (!amount.ok) return amount;
    const end = pattern(/\./u)(ctx, amount.pos);
    if (!end.ok) return end;
    const subject = {
      kind: 'noun' as const,
      det: 'you' as const,
      filter: { raw: 'Your' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos + 4 },
      rule: 'static.maximum-hand-size-reduced',
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [{ kind: 'maxHandSizeReduced', amount: amount.value }],
        span: { start: pos, end: end.pos },
        rule: 'static.maximum-hand-size-reduced',
      },
      pos: end.pos,
    };
  },
});

export const HAND_SIZE_STATIC_RULES = [
  STATIC_MAXIMUM_HAND_SIZE,
  STATIC_MAXIMUM_HAND_SIZE_REDUCED,
  STATIC_OPPONENTS_MAXIMUM_HAND_SIZE_REDUCED,
];
