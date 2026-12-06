/**
 * Trigger rule of Vampiric Dragon and Markov Enforcer: "a creature dealt damage by ~ this turn dies" (CR 120.3, 700.4, 603.10a: the creature is read as it last was on the battlefield).
 * The engine's `dies` over a creature `dealtDamageBySourceThisTurn`, which reads the turn log for the damage this source dealt. Not read: another noun, a controller, "another", a source other
 * than the card itself, "combat damage", an event other than dying.
 */
import { fail, pattern } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { defineRule, quietly } from '../registry';
import { makeNoun } from './subjects';

const ID = 'trigger.creature-dealt-damage-by-self-dies';

/** `trigger.creature-dealt-damage-by-self-dies`: "a creature dealt damage by ~ this turn dies" (CR 120.3, 700.4, 603.10a). */
export const TRIGGER_CREATURE_DEALT_DAMAGE_BY_SELF_DIES = defineRule<IrTrigger>({
  id: ID,
  family: 'trigger',
  leading: ['a'],
  cites: [
    'CR 120.3 (Damage)',
    'CR 700.4 (General)',
    'CR 603.10a (Handling Triggered Abilities)',
    'CR 400.7 (Zones)',
  ],
  examples: ['a creature dealt damage by ~ this turn dies'],
  rejects: [
    'a creature dealt damage by ~ dies',
    'a creature dealt damage by ~ this turn dies or',
    'a creature dealt damage by ~ this turn enters',
    'another creature dealt damage by ~ this turn dies',
    'a creature you control dealt damage by ~ this turn dies',
    'a creature dealt combat damage by ~ this turn dies',
    'a creature dealt damage by a Vampire this turn dies',
    'a permanent dealt damage by ~ this turn dies',
    'creatures dealt damage by ~ this turn die',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/a creature dealt damage by ~ this turn dies(?![\p{L}\p{N}'’])(?!\s+or\b)/iu)(
      ctx,
      pos,
    );
    if (!r.ok) return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    const subject = makeNoun(ID, span, 'a', {
      types: ['creature'],
      dealtDamageBySourceThisTurn: true,
      raw: 'a creature dealt damage by ~ this turn',
    });
    return {
      ok: true,
      value: { kind: 'trigger', event: 'dies', subject, args: {}, span, rule: ID },
      pos: r.pos,
    };
  },
});

export const DEALT_DAMAGE_BY_DIES_TRIGGER_RULES = [TRIGGER_CREATURE_DEALT_DAMAGE_BY_SELF_DIES].map(
  quietly,
);
