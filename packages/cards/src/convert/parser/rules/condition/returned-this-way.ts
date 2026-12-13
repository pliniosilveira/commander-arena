/**
 * Condition rule of the permanents a "return" put into a hand: "if you return four or more nontoken permanents you control this way" (Flood of Tears; CR 608.2c: what the instruction before it
 * did, 110.5: a token is a permanent that is not a card, 111.7). What the engine can run is the lowering's business (`lower/conditions.ts`).
 */
import { fail, pattern } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { quantity } from '../amount/index';
import { defineRule } from '../registry';

const END = "(?![\\p{L}\\p{N}'’])";

/**
 * `condition.returned-own-nontoken-this-way`: "you return four or more nontoken permanents you control this way". The engine's `thisWayAtLeast` of `returnedToHandOwnNontoken`: the nontoken
 * permanents the controller controlled as an instruction before it in the same text put them into a hand. Not read: "one or more" below one, tokens counted, "creatures", a controller other
 * than "you control", another verb, "that way", the past tense, a trailing "and".
 */
export const CONDITION_RETURNED_OWN_NONTOKEN_THIS_WAY = defineRule<IrCondition>({
  id: 'condition.returned-own-nontoken-this-way',
  family: 'condition',
  leading: ['you'],
  cites: ['CR 608.2c (Resolving Spells and Abilities)', 'CR 110.5 (Permanents)'],
  examples: [
    'you return four or more nontoken permanents you control this way',
    'You return four or more nontoken permanents you control this way',
    'you return two or more nontoken permanents you control this way',
  ],
  rejects: [
    'you return four nontoken permanents you control this way',
    'you return zero or more nontoken permanents you control this way',
    'you return four or more permanents you control this way',
    'you return four or more nontoken creatures you control this way',
    'you return four or more nontoken permanents this way',
    'you return four or more nontoken permanents you control',
    'you return four or more nontoken permanents you control that way',
    'you returned four or more nontoken permanents you control this way',
    'an opponent returns four or more nontoken permanents you control this way',
    'you return four or more nontoken permanents you control this way and',
  ],
  parse: (ctx, pos) => {
    const head = pattern(/you return /iu)(ctx, pos);
    if (!head.ok) return head;
    const n = quantity(ctx, head.pos);
    if (!n.ok) return n;
    const rest = pattern(
      new RegExp(` or more nontoken permanents you control this way${END}`, 'iu'),
    )(ctx, n.pos);
    if (!rest.ok) return rest;
    if (n.value < 1) return fail(ctx, pos);
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'returnedOwnNontokenThisWay', atLeast: n.value },
        span: { start: pos, end: rest.pos },
        rule: 'condition.returned-own-nontoken-this-way',
      },
      pos: rest.pos,
    };
  },
});

export const RETURNED_THIS_WAY_CONDITION_RULES = [CONDITION_RETURNED_OWN_NONTOKEN_THIS_WAY];
