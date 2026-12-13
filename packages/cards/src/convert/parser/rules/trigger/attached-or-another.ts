/**
 * Trigger rule of One with the Kami: "enchanted creature or another modified creature you control dies" (CR 603.2c, 603.10a, 700.4, 303.4b): the creature an Aura enchants, or any other
 * permanent of a kind, with one death event. The lowering reads it as one ability whose subject is either (the engine's `dies` with an `anyOf` filter), so a creature that is both the
 * enchanted one and of the kind triggers it once, not twice.
 */
import { literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { defineRule } from '../registry';
import { attachedSubject, objectSubject } from './subjects';

export const TRIGGER_ATTACHED_OR_ANOTHER = defineRule<IrTrigger>({
  id: 'trigger.attached-or-another',
  family: 'trigger',
  leading: ['enchanted'],
  cites: [
    'CR 603.2c (Handling Triggered Abilities)',
    'CR 603.10a (Handling Triggered Abilities)',
    'CR 700.4 (Dies)',
    'CR 303.4b (Auras)',
  ],
  examples: [
    'enchanted creature or another modified creature you control dies',
    'enchanted creature or another creature you control dies',
    'enchanted creature or another creature dies',
  ],
  rejects: [
    'enchanted creature or a modified creature you control dies',
    'enchanted creature or another modified creature you control',
    'enchanted creature or another modified creature you control dies or attacks',
    'enchanted creature or another modified creature you control die',
    'enchanted creature or another modified creature you control dies.',
    'equipped creature or another modified creature you control dies',
    '~ or another modified creature you control dies',
    'another modified creature you control or enchanted creature dies',
    'enchanted creature or another modified creature you control or another creature dies',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      satisfy(attachedSubject(), (n) => n.det === 'enchanted'),
      literal(' or '),
      satisfy(objectSubject('trigger.attached-or-another'), (n) => n.other),
      pattern(/ (?:dies|is put into a graveyard from the battlefield)(?![\p{L}\p{N}])(?! or\b)/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [attached, , other] = r.value;
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'dies',
        subject: attached,
        alsoSubject: other,
        args: {},
        span: { start: pos, end: r.pos },
        rule: 'trigger.attached-or-another',
      },
      pos: r.pos,
    };
  },
});

export const ATTACHED_OR_ANOTHER_TRIGGER_RULES = [TRIGGER_ATTACHED_OR_ANOTHER];
