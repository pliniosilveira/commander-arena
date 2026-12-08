/**
 * Trigger rule of a double-faced permanent that transforms into the face the ability is printed on (CR 701.27e, 603.2, 712.18): `trigger.transforms-into-self`. The permanent is the same
 * object after it transforms, so the ability of the face it has turned to is the one that triggers. The engine's `transforms` over `this`.
 */
import { literal, pattern, sequence } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { defineRule } from '../registry';
import { makeNoun } from './subjects';

const ID = 'trigger.transforms-into-self';

/**
 * `trigger.transforms-into-self`: "~ transforms into ~" (the first "~" is the permanent, the second its own face, whose name the ability is printed under; Avacyn, the Purifier).
 * Not read: another permanent ("a creature you control transforms"), a face of another name, "transforms" alone, "is transformed", "transforms or".
 */
export const TRIGGER_TRANSFORMS_INTO_SELF = defineRule<IrTrigger>({
  id: ID,
  family: 'trigger',
  leading: ['~'],
  cites: [
    'CR 701.27e (Transform)',
    'CR 712.18 (Double-Faced Cards)',
    'CR 603.2 (Handling Triggered Abilities)',
  ],
  examples: ['~ transforms into ~'],
  rejects: [
    '~ transforms',
    '~ transforms into a creature',
    '~ is transformed',
    '~ transforms into ~ or attacks',
    'a creature you control transforms into ~',
    'another creature transforms into ~',
    '~ transforms into ~ again',
  ],
  parse: (ctx, pos) => {
    const r = sequence(literal('~'), pattern(/ transforms into ~(?![\p{L}\p{N}])(?! or\b)/iu))(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'transforms',
        subject: makeNoun(ID, { start: pos, end: pos + 1 }, 'self', { raw: '~' }),
        args: {},
        span,
        rule: ID,
      },
      pos: r.pos,
    };
  },
});

export const TRANSFORMS_TRIGGER_RULES = [TRIGGER_TRANSFORMS_INTO_SELF] as const;
