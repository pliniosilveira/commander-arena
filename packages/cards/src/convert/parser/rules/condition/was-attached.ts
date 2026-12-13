/**
 * Condition of Cass, Hand of Vengeance: "it was enchanted or equipped" (CR 303.4, 301.5, 603.4, 113.7a), the intervening "if" of a trigger about a permanent that left the battlefield. The
 * lowering reads it as the engine's `subjectMatches` with `enchanted` or `equipped` (read from what was attached to the permanent as it left).
 */
import { pattern } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { defineRule } from '../registry';

const ID = 'condition.was-attached';

/**
 * `condition.was-attached`: "it was enchanted", "it was equipped", "it was enchanted or equipped" (either order). Not read: "it was enchanted by an Aura", "it wasn't equipped", "it was
 * enchanted and equipped", "it was equipped with".
 */
export const CONDITION_WAS_ATTACHED = defineRule<IrCondition>({
  id: ID,
  family: 'condition',
  leading: ['it'],
  cites: [
    'CR 303.4 (Auras)',
    'CR 301.5 (Equipment)',
    'CR 603.4 (Handling Triggered Abilities)',
    'CR 113.7a (Abilities)',
  ],
  examples: [
    'it was enchanted or equipped',
    'it was equipped or enchanted',
    'it was enchanted',
    'it was equipped',
  ],
  rejects: [
    'it was enchanted by an Aura',
    "it wasn't equipped",
    'it was enchanted and equipped',
    'it was equipped with',
    'it was enchanted or',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /it was (enchanted|equipped)(?: or (enchanted|equipped))?(?![\p{L}\p{N}'’])(?! (?:by|with|and|or)\b)/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const words = [r.value[1], r.value[2]]
      .filter((w): w is string => w !== undefined)
      .map((w) => w.toLowerCase());
    if (words.length === 2 && words[0] === words[1]) return { ok: false, pos, expected: ID };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: {
          kind: 'wasAttached',
          enchanted: words.includes('enchanted'),
          equipped: words.includes('equipped'),
        },
        span: { start: pos, end: r.pos },
        rule: ID,
      },
      pos: r.pos,
    };
  },
});

export const WAS_ATTACHED_CONDITION_RULES = [CONDITION_WAS_ATTACHED];
