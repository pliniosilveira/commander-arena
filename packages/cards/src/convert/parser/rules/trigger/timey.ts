/** Trigger rules of the Doctor Who cards: each rule is one phrase; the lowering is the plain trigger lowering. */
import { map, pattern, sequence } from '../../combinators';
import type { IrNoun, IrTrigger } from '../../ir/types';
import { defineRule, spanned } from '../registry';
import { makeNoun } from './subjects';

const RULE = 'trigger.self-or-paired-dealt-damage';

/**
 * `trigger.self-or-paired-dealt-damage`: "~ or a creature it's paired with is dealt damage" (Donna Noble; CR 120.3, 603.2, 702.95b): the damage may be dealt to the
 * permanent or to its partner. The engine's `dealtDamage` with `selfOrPaired`. Not read: another subject, combat or noncombat damage, "each other".
 */
export const TRIGGER_SELF_OR_PAIRED_DEALT_DAMAGE = defineRule<IrTrigger>({
  id: RULE,
  family: 'trigger',
  leading: ['~'],
  cites: ['CR 120.3 (Damage)', 'CR 603.2 (Handling Triggered Abilities)', 'CR 702.95b (Soulbond)'],
  examples: [
    "~ or a creature it's paired with is dealt damage",
    '~ or a creature it’s paired with is dealt damage',
  ],
  rejects: [
    "~ or a creature it's paired with is dealt combat damage",
    '~ or a creature you control is dealt damage',
    "~ or a creature it's paired with dies",
    '~ is dealt damage',
  ],
  parse: map(
    spanned(
      sequence(
        pattern(/~ or a creature it['’]s paired with is dealt damage(?![\p{L}\p{N}]| by )/iu),
      ),
    ),
    ({ span }): IrTrigger => {
      const subject: IrNoun = makeNoun(RULE, span, 'a', {
        raw: "~ or a creature it's paired with",
        selfOrPaired: true,
      });
      return { kind: 'trigger', event: 'dealtDamage', subject, args: {}, span, rule: RULE };
    },
  ),
});

export const TIMEY_TRIGGER_RULES = [TRIGGER_SELF_OR_PAIRED_DEALT_DAMAGE];
