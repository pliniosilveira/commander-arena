/**
 * Trigger rules of the Virtue and Valor deck (issue 139): "an Aura you control becomes attached to a creature you control" (Siona, Captain of the Pyleas; CR 701.3, 303.4f, 603.2).
 * Each says what the text says; what the engine can run is the lowering's business (`lower/triggers.ts`).
 */
import { pattern } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { defineRule } from '../registry';
import { makeNoun } from './subjects';

/**
 * `trigger.aura-becomes-attached`: "an Aura you control becomes attached to a creature you control" (CR 701.3: to attach is to put an Aura or Equipment onto a permanent; CR 303.4f:
 * an Aura that enters the battlefield attached to a permanent becomes attached to it as it enters, and the ability triggers then too; an Aura already attached to the permanent an
 * effect tries to attach it to does not become attached to it again, so nothing triggers). The Aura is the subject and the creature the host; the engine's `becomesAttached`. Not read:
 * "an Aura becomes attached" (whose Aura), "an Equipment you control becomes attached", "an Aura an opponent controls", "to a permanent", "to another creature", "to this creature",
 * a plural, other words after it.
 */
export const TRIGGER_AURA_BECOMES_ATTACHED = defineRule<IrTrigger>({
  id: 'trigger.aura-becomes-attached',
  family: 'trigger',
  leading: ['an'],
  cites: ['CR 701.3 (Attach)', 'CR 303.4f (Auras)', 'CR 603.2 (Handling Triggered Abilities)'],
  examples: ['an Aura you control becomes attached to a creature you control'],
  rejects: [
    'an Aura becomes attached to a creature you control',
    'an Equipment you control becomes attached to a creature you control',
    'an Aura an opponent controls becomes attached to a creature you control',
    'an Aura you control becomes attached to a permanent you control',
    'an Aura you control becomes attached to a creature',
    'an Aura you control becomes attached to another creature you control',
    'an Aura you control becomes attached to ~',
    'Auras you control become attached to a creature you control',
    'an Aura you control becomes attached to a creature you control or',
    'an Aura you control becomes attached to a creature you control.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /an Aura you control becomes attached to a creature you control(?![\p{L}\p{N}])(?!\s+or(?![\p{L}\p{N}]))/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'becomesAttached',
        subject: makeNoun('trigger.aura-becomes-attached', span, 'a', {
          subtypes: ['Aura'],
          controller: 'you',
          raw: 'an Aura you control',
        }),
        host: makeNoun('trigger.aura-becomes-attached', span, 'a', {
          types: ['creature'],
          controller: 'you',
          raw: 'a creature you control',
        }),
        args: {},
        span,
        rule: 'trigger.aura-becomes-attached',
      },
      pos: r.pos,
    };
  },
});

export const VIRTUE_AURA_TRIGGER_RULES = [TRIGGER_AURA_BECOMES_ATTACHED];
