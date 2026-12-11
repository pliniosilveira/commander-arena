/**
 * Trigger rules for a card whose name names several beings and so takes a plural verb ("Whenever Tui and La become tapped, draw a card."; the name is `~`). The permanent is
 * still one object: the event is the engine's `becomesTapped` / `becomesUntapped` of the permanent itself (CR 603.2, 701.26a, 603.2e: not when it enters tapped), and "them"
 * of the body is that permanent, so its noun is plural for the binder (`them`), never for the lowering (`det: 'self'`).
 */
import { pattern, sequence } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { defineRule } from '../registry';
import { makeNoun } from './subjects';

function pluralSelf(id: string, event: 'becomesTapped' | 'becomesUntapped', word: string) {
  return defineRule<IrTrigger>({
    id,
    family: 'trigger',
    leading: ['~'],
    cites: ['CR 603.2e (Handling Triggered Abilities)', 'CR 701.26a (Tap and Untap)'],
    examples: [`~ become ${word}`],
    rejects: [
      `~ becomes ${word}`,
      `~ become ${word} or attacks`,
      `another creature you control become ${word}`,
      `creatures you control become ${word}`,
      `~ become ${word === 'tapped' ? 'untapped' : 'tapped'}`,
      `~ become ${word},`,
    ],
    parse: (ctx, pos) => {
      const r = sequence(
        pattern(/~(?![\p{L}\p{N}])/iu),
        pattern(new RegExp(` become ${word}(?![\\p{L}\\p{N}])`, 'iu')),
      )(ctx, pos);
      if (!r.ok) return r;
      const span = { start: pos, end: r.pos };
      const subject = makeNoun(id, { start: pos, end: pos + 1 }, 'self', { raw: '~' });
      return {
        ok: true,
        value: {
          kind: 'trigger',
          event,
          subject: { ...subject, plural: true },
          args: {},
          span,
          rule: id,
        },
        pos: r.pos,
      };
    },
  });
}

/** `trigger.plural-self-becomes-tapped`: "~ become tapped" (a name with a plural verb). */
export const TRIGGER_PLURAL_SELF_BECOMES_TAPPED = pluralSelf(
  'trigger.plural-self-becomes-tapped',
  'becomesTapped',
  'tapped',
);

/** `trigger.plural-self-becomes-untapped`: "~ become untapped" (a name with a plural verb). */
export const TRIGGER_PLURAL_SELF_BECOMES_UNTAPPED = pluralSelf(
  'trigger.plural-self-becomes-untapped',
  'becomesUntapped',
  'untapped',
);

export const PLURAL_SELF_TAP_TRIGGER_RULES = [
  TRIGGER_PLURAL_SELF_BECOMES_TAPPED,
  TRIGGER_PLURAL_SELF_BECOMES_UNTAPPED,
];
