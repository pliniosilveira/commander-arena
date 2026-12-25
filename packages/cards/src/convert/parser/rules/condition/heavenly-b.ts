/**
 * Condition of the Heavenly Inferno deck (issue 220, group B): "this ability has been activated four or more times this turn" (Dragon Whelp; CR 602.2, 608.2c). The engine's
 * `abilityActivatedTimes`.
 */
import { fail, pattern } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule } from '../registry';

const NUMBERS: Readonly<Record<string, number>> = { two: 2, three: 3, four: 4, five: 5, six: 6 };

/**
 * `condition.activated-times`: "this ability has been activated four or more times this turn" (CR 602.2, 608.2c). Not read: a count without "or more", another number
 * word, another subject, another span than the turn, the past tense.
 */
export const CONDITION_ACTIVATED_TIMES = defineRule<IrCondition>({
  id: 'condition.activated-times',
  family: 'condition',
  leading: ['this'],
  cites: [
    'CR 602.2 (Activating Activated Abilities)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    'this ability has been activated four or more times this turn',
    'This ability has been activated two or more times this turn',
  ],
  rejects: [
    'this ability has been activated four times this turn',
    'this ability has been activated four or more times',
    'this ability has been activated four or more times this game',
    'that ability has been activated four or more times this turn',
    'this ability was activated four or more times this turn',
    'this ability has been activated one or more times this turn',
    'this ability has been activated four or more times this turn and',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      new RegExp(
        `this ability has been activated (two|three|four|five|six) or more times this turn${BOUNDARY}(?! and\\b)`,
        'iu',
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const atLeast = NUMBERS[(r.value[1] ?? '').toLowerCase()];
    if (atLeast === undefined) return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'abilityActivatedTimes', atLeast },
        span,
        rule: 'condition.activated-times',
      },
      pos: r.pos,
    };
  },
});

export const HEAVENLY_B_CONDITION_RULES = [CONDITION_ACTIVATED_TIMES];
