/**
 * Trigger rule of "Whenever an enchanted creature or enchantment creature you control attacks, ..." (Kestia, the Cultivator; CR 508.1, 303.4, 205.2a, 603.2):
 * `trigger.enchanted-or-enchantment-creature-attacks`.
 */
import { pattern } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { defineRule, quietly } from '../registry';
import { makeNoun } from './subjects';

const ID = 'trigger.enchanted-or-enchantment-creature-attacks';

/**
 * `trigger.enchanted-or-enchantment-creature-attacks`: "an enchanted creature or enchantment creature you control attacks" (CR 508.1: a creature declared as an attacker; CR 303.4: an
 * enchanted creature has an Aura attached to it; CR 205.2a: an enchantment creature is both types; CR 603.2: once for each creature declared). The subject is a creature you control that
 * is enchanted or an enchantment ("you control" belongs to both), so the engine's `attacks` of a creature filter with `controller` you and an `anyOf` of `enchanted` and the type
 * enchantment. Not read: "enchanted creature attacks" (the permanent an Aura is attached to), another controller or none, plural creatures, another event, another type word.
 */
export const TRIGGER_ENCHANTED_OR_ENCHANTMENT_CREATURE_ATTACKS = defineRule<IrTrigger>({
  id: ID,
  family: 'trigger',
  leading: ['an'],
  cites: [
    'CR 508.1 (Declare Attackers Step)',
    'CR 303.4 (Auras)',
    'CR 205.2a (Card Types)',
    'CR 603.2 (Handling Triggered Abilities)',
  ],
  examples: ['an enchanted creature or enchantment creature you control attacks'],
  rejects: [
    'an enchanted creature or enchantment creature attacks',
    'an enchanted creature or enchantment creature you control attack',
    'an enchanted creature or enchantment creature you control attacks or',
    'an enchanted creature or enchantment creature you control attacks you',
    'an enchanted creature or enchantment creature your opponents control attacks',
    'an enchanted creature or artifact creature you control attacks',
    'an enchanted creature or enchantment creatures you control attacks',
    'an enchanted creature you control attacks',
    'enchanted creature or enchantment creature you control attacks',
    'an enchantment creature or enchanted creature you control attacks',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /an enchanted creature or enchantment creature you control attacks(?![\p{L}\p{N}'’])(?!\s+(?:you|or|and)(?![\p{L}\p{N}]))/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const subject = makeNoun(ID, span, 'a', {
      types: ['creature'],
      controller: 'you',
      anyOf: [
        { enchanted: true, raw: 'enchanted' },
        { types: ['enchantment'], raw: 'enchantment' },
      ],
      raw: r.value[0],
    });
    return {
      ok: true,
      value: { kind: 'trigger', event: 'attacks', subject, args: {}, span, rule: ID },
      pos: r.pos,
    };
  },
});

export const ENCHANTED_OR_ENCHANTMENT_TRIGGER_RULES = [
  TRIGGER_ENCHANTED_OR_ENCHANTMENT_CREATURE_ATTACKS,
].map(quietly);
