/**
 * Trigger rule of Vampiric Dragon and Markov Enforcer: "a creature dealt damage by ~ this turn dies" (CR 120.3, 700.4, 603.10a: the creature is read as it last was on the battlefield).
 * The engine's `dies` over a creature `dealtDamageBySourceThisTurn`, which reads the turn log for the damage this source dealt. Not read: another noun, a controller, "another", a source other
 * than the card itself, "combat damage", an event other than dying.
 */
import { fail, pattern } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { CREATURE_TYPES } from '../noun/creature-types';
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

const BY_KIND_ID = 'trigger.creature-dealt-damage-by-kind-dies';

/**
 * `trigger.creature-dealt-damage-by-kind-dies`: "another creature dealt damage this turn by a Spider you controlled dies" (Shelob, Child of Ungoliant; CR 120.3, 113.7a: the source is read as it
 * was as it dealt the damage, so one that has left or changed since still counts; CR 603.10a, 400.7: the creature is read as it last was on the battlefield). The engine's `dies` over a
 * creature with `dealtDamageThisTurnBy` (the creature type, the controller of the ability). Not read: a noun other than "creature", a type that is no creature type, a controller other than
 * "you", "combat damage", "control" in the present tense, an event other than dying.
 */
export const TRIGGER_CREATURE_DEALT_DAMAGE_BY_KIND_DIES = defineRule<IrTrigger>({
  id: BY_KIND_ID,
  family: 'trigger',
  leading: ['a', 'another'],
  cites: [
    'CR 120.3 (Damage)',
    'CR 113.7a (Abilities)',
    'CR 603.10a (Handling Triggered Abilities)',
    'CR 400.7 (Zones)',
  ],
  examples: [
    'another creature dealt damage this turn by a Spider you controlled dies',
    'a creature dealt damage this turn by a Vampire you controlled dies',
    'another creature dealt damage this turn by an Elf you controlled dies',
  ],
  rejects: [
    'another creature dealt damage this turn by a Spider you control dies',
    'another creature dealt damage this turn by a Spider an opponent controlled dies',
    'another creature dealt damage this turn by a Spider dies',
    'another creature dealt combat damage this turn by a Spider you controlled dies',
    'another creature dealt damage this turn by a Banana you controlled dies',
    'another creature dealt damage this turn by a spider you controlled dies',
    'another permanent dealt damage this turn by a Spider you controlled dies',
    'another creature dealt damage this turn by a Spider you controlled dies or',
    'another creature dealt damage this turn by a Spider you controlled enters',
    'creatures dealt damage this turn by a Spider you controlled die',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /(a|another) creature dealt damage this turn by an? ([A-Z][a-z]+) you controlled dies(?![\p{L}\p{N}'’])(?!\s+or\b)/u,
    )(ctx, pos);
    if (!r.ok) return fail(ctx, pos);
    const kind = r.value[2] ?? '';
    if (!CREATURE_TYPES.has(kind)) return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    const subject = makeNoun(
      BY_KIND_ID,
      span,
      'a',
      {
        types: ['creature'],
        dealtDamageThisTurnBy: { subtypes: [kind] },
        raw: r.value[0].replace(/ dies$/u, ''),
      },
      r.value[1] === 'another',
    );
    return {
      ok: true,
      value: { kind: 'trigger', event: 'dies', subject, args: {}, span, rule: BY_KIND_ID },
      pos: r.pos,
    };
  },
});

export const DEALT_DAMAGE_BY_DIES_TRIGGER_RULES = [
  TRIGGER_CREATURE_DEALT_DAMAGE_BY_SELF_DIES,
  TRIGGER_CREATURE_DEALT_DAMAGE_BY_KIND_DIES,
].map(quietly);
