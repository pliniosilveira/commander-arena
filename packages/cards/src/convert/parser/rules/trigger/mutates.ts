/**
 * Trigger rule of a creature that mutates (CR 702.140d, 603.2): `trigger.mutates-self`. A mutating creature spell has merged with a creature as it resolved; the ability
 * of the merged permanent triggers. The engine's `mutates` over `this`.
 */
import { literal, pattern, sequence } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { defineRule } from '../registry';
import { makeNoun } from './subjects';

const ID = 'trigger.mutates-self';

/**
 * `trigger.mutates-self`: "~ mutates" (Illuna, Apex of Wishes: "Whenever this creature mutates"). Not read: another creature ("a creature you control mutates"),
 * "mutates" alone, "mutates into", "is mutated", "mutates or attacks".
 */
export const TRIGGER_MUTATES_SELF = defineRule<IrTrigger>({
  id: ID,
  family: 'trigger',
  leading: ['~'],
  cites: ['CR 702.140d (Mutate)', 'CR 603.2 (Handling Triggered Abilities)'],
  examples: ['~ mutates'],
  rejects: [
    'mutates',
    '~ mutates into ~',
    '~ is mutated',
    '~ mutates or attacks',
    'a creature you control mutates',
    'another creature mutates',
    '~ mutate',
  ],
  parse: (ctx, pos) => {
    const r = sequence(literal('~'), pattern(/ mutates(?![\p{L}\p{N}])(?! (?:or|into)\b)/iu))(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'mutates',
        subject: makeNoun(ID, { start: pos, end: pos + 1 }, 'self', { raw: '~' }),
        args: {},
        span,
        rule: ID,
      },
      pos: r.pos,
    };
  },
});

export const MUTATES_TRIGGER_RULES = [TRIGGER_MUTATES_SELF] as const;
