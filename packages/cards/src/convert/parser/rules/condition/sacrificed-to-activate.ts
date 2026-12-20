/**
 * Condition of Ashnod the Uncaring: "if one or more permanents were sacrificed to activate it" (CR 602.2b, 118.3, 701.21a, 603.4), the intervening "if" of "Whenever you activate an ability of an
 * artifact or creature that isn't a mana ability". It is about the activation itself (the sacrifice paid as a cost of the ability), so the lowering of the trigger turns it into a part of the
 * engine's `activatesAbility` event (`sacrificedAsCost`), read once as the ability is activated.
 */
import { pattern } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { NUMBER_WORDS } from '../amount/number-words';
import { defineRule } from '../registry';

const ID = 'condition.sacrificed-to-activate';

/**
 * `condition.sacrificed-to-activate`: "one or more permanents were sacrificed to activate it". Only the whole phrase. Not read: another noun ("creatures"), "a permanent was sacrificed",
 * "to cast it", "to activate that ability", a join with another condition.
 */
export const CONDITION_SACRIFICED_TO_ACTIVATE = defineRule<IrCondition>({
  id: ID,
  family: 'condition',
  leading: ['one'],
  cites: [
    'CR 602.2b (Activating Activated Abilities)',
    'CR 118.3 (Costs)',
    'CR 701.21a (Sacrifice)',
    'CR 603.4 (Handling Triggered Abilities)',
  ],
  examples: ['one or more permanents were sacrificed to activate it'],
  rejects: [
    'one or more creatures were sacrificed to activate it',
    'a permanent was sacrificed to activate it',
    'one or more permanents were sacrificed to cast it',
    'one or more permanents were sacrificed to activate that ability',
    'one or more permanents were sacrificed to activate it and',
    'one or more permanents were sacrificed this turn',
    'one or more permanents were sacrificed',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /one or more permanents were sacrificed to activate it(?![\p{L}\p{N}'’])(?! (?:and|or)\b)/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'sacrificedToActivate' },
        span: { start: pos, end: r.pos },
        rule: ID,
      },
      pos: r.pos,
    };
  },
});

const LIFE_ID = 'condition.life-paid-to-activate';

/**
 * `condition.life-paid-to-activate`: "life was paid to activate it" (Verrak, Warped Sengir; CR 602.2b, 118.3, 119.4, 603.4), the intervening "if" of "Whenever you activate an ability that isn't a
 * mana ability": a payment of life that is a cost of the ability itself. Read like the sacrifice, as a part of the engine's `activatesAbility` event (`lifePaidAsCost`). Only the whole phrase. Not read:
 * "mana was paid", "life was lost", "life was paid to cast it", "life was paid to activate that ability", a join with another condition.
 */
export const CONDITION_LIFE_PAID_TO_ACTIVATE = defineRule<IrCondition>({
  id: LIFE_ID,
  family: 'condition',
  leading: ['life'],
  cites: [
    'CR 602.2b (Activating Activated Abilities)',
    'CR 118.3 (Costs)',
    'CR 119.4 (Life)',
    'CR 603.4 (Handling Triggered Abilities)',
  ],
  examples: ['life was paid to activate it'],
  rejects: [
    'mana was paid to activate it',
    'life was lost to activate it',
    'life was paid to cast it',
    'life was paid to activate that ability',
    'life was paid to activate it and',
    'life was paid to activate it or',
    'life was paid',
    'one life was paid to activate it',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/life was paid to activate it(?![\p{L}\p{N}'’])(?! (?:and|or)\b)/iu)(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'lifePaidToActivate' },
        span: { start: pos, end: r.pos },
        rule: LIFE_ID,
      },
      pos: r.pos,
    };
  },
});

const LOYALTY_ID = 'condition.loyalty-removed-to-activate';

/**
 * `condition.loyalty-removed-to-activate`: "you removed two or more loyalty counters to activate it" (Way of the Mind Sculptor; CR 606.4, 606.5, 107.3a, 603.4), the intervening "if" of "Whenever you
 * activate a loyalty ability": the loyalty counters the total cost removed (a [-X] removes the X announced). Read like the sacrifice, as a part of the engine's `activatesAbility` event
 * (`loyaltyRemovedAsCost`). A number word from two to ten. Not read: "one or more" (no real line), a digit, another kind of counter, "to cast it", a join with another condition.
 */
export const CONDITION_LOYALTY_REMOVED_TO_ACTIVATE = defineRule<IrCondition>({
  id: LOYALTY_ID,
  family: 'condition',
  leading: ['you'],
  cites: [
    'CR 606.4 (Loyalty Abilities)',
    'CR 606.5 (Loyalty Abilities)',
    'CR 107.3a (Numbers and Symbols)',
    'CR 603.4 (Handling Triggered Abilities)',
  ],
  examples: [
    'you removed two or more loyalty counters to activate it',
    'you removed three or more loyalty counters to activate it',
  ],
  rejects: [
    'you removed one or more loyalty counters to activate it',
    'you removed 2 or more loyalty counters to activate it',
    'you removed two or more +1/+1 counters to activate it',
    'you removed two loyalty counters to activate it',
    'you removed two or more loyalty counters to cast it',
    'you removed two or more loyalty counters to activate it and',
    'you removed two or more loyalty counters',
    'an opponent removed two or more loyalty counters to activate it',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      new RegExp(
        `you removed (${NUMBER_WORDS.slice(1, 10).join('|')}) or more loyalty counters to activate it(?![\\p{L}\\p{N}'’])(?! (?:and|or)\\b)`,
        'iu',
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const atLeast = NUMBER_WORDS.indexOf((r.value[1] ?? '').toLowerCase() as never) + 1;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'loyaltyRemovedToActivate', atLeast },
        span: { start: pos, end: r.pos },
        rule: LOYALTY_ID,
      },
      pos: r.pos,
    };
  },
});

export const SACRIFICED_TO_ACTIVATE_CONDITION_RULES = [
  CONDITION_SACRIFICED_TO_ACTIVATE,
  CONDITION_LIFE_PAID_TO_ACTIVATE,
  CONDITION_LOYALTY_REMOVED_TO_ACTIVATE,
];
