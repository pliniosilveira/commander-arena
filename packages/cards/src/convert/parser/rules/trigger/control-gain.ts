/**
 * Trigger rule of the permanent that changes hands (Risky Move; CR 613.1b, 110.2, 603.2): "When you gain control of ~ from another player". Says what the text says; what the engine
 * can run is the lowering's business (`lower/triggers.ts`).
 */
import { fail, pattern } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { defineRule } from '../registry';

/**
 * `trigger.gain-control-of-this-from-another-player`: "you gain control of ~ from another player" (the permanent with the ability passed to its controller from another player; CR 613.1b).
 * The engine's `gainsControlOfThis`. Not read: another permanent, another player, "an opponent", no "from another player", the past tense, more words after it.
 */
export const TRIGGER_GAIN_CONTROL_OF_THIS = defineRule<IrTrigger>({
  id: 'trigger.gain-control-of-this-from-another-player',
  family: 'trigger',
  leading: ['you'],
  cites: ['CR 613.1b (Layer 2)', 'CR 603.2 (Handling Triggered Abilities)'],
  examples: ['you gain control of ~ from another player'],
  rejects: [
    'you gain control of ~',
    'you gain control of another permanent from another player',
    'you gain control of ~ from an opponent',
    'an opponent gains control of ~ from another player',
    'you gained control of ~ from another player',
    'you gain control of ~ from another player or',
    'you gain control of ~ from another player and',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /you gain control of ~ from another player(?![\p{L}\p{N}])(?!\s+(?:or|and)(?![\p{L}\p{N}]))/iu,
    )(ctx, pos);
    if (!r.ok) return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'gainsControlOfThis',
        args: {},
        span,
        rule: 'trigger.gain-control-of-this-from-another-player',
      },
      pos: r.pos,
    };
  },
});

/**
 * `trigger.lose-control-of-this`: "you lose control of ~" (Khârn the Betrayer; the permanent with the ability passed from its controller, CR 613.1b, 110.2). The engine's
 * `losesControlOfThis`, whose ability belongs to the player who lost control. Not read: another permanent, another player, the past tense, more words after it.
 */
export const TRIGGER_LOSE_CONTROL_OF_THIS = defineRule<IrTrigger>({
  id: 'trigger.lose-control-of-this',
  family: 'trigger',
  leading: ['you'],
  cites: ['CR 613.1b (Layer 2)', 'CR 603.2 (Handling Triggered Abilities)'],
  examples: ['you lose control of ~'],
  rejects: [
    'you lose control of another permanent',
    'an opponent loses control of ~',
    'you lost control of ~',
    'you lose control of ~ to an opponent',
    'you lose control of ~ or',
    'you lose control of ~ and',
    'you lose control of',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /you lose control of ~(?![\p{L}\p{N}~])(?!\s+(?:or|and|to|from)(?![\p{L}\p{N}]))/iu,
    )(ctx, pos);
    if (!r.ok) return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'losesControlOfThis',
        args: {},
        span,
        rule: 'trigger.lose-control-of-this',
      },
      pos: r.pos,
    };
  },
});

export const CONTROL_GAIN_TRIGGER_RULES = [
  TRIGGER_GAIN_CONTROL_OF_THIS,
  TRIGGER_LOSE_CONTROL_OF_THIS,
];
