/**
 * Static abilities of an Aura or an Equipment that tax its host (Oppressive Rays, Psemilla deck, issue 1165): "Enchanted creature can't attack or block unless its controller pays {3}."
 * (CR 508.1d, 508.1h, 509.1c, 509.1d) and "Activated abilities of enchanted creature cost {3} more to activate." (CR 601.2f, 602.2b, 605.1a).
 */
import { fail, literal, pattern, quiet, sequence } from '../../combinators';
import type { IrNoun, IrStatic } from '../../ir/types';
import { defineRule, family, quietly } from '../registry';
import { staticOf } from './angels-words';

/** Only "enchanted creature" or "equipped creature", with no supertype: the host the engine's `hostOfSource` reads, a creature. */
function plainCreatureHost(noun: IrNoun): boolean {
  const { types, supertypes, subtypes } = noun.filter;
  return (
    (noun.det === 'enchanted' || noun.det === 'equipped') &&
    types?.length === 1 &&
    types[0] === 'creature' &&
    (supertypes ?? []).length === 0 &&
    (subtypes ?? []).length === 0
  );
}

/**
 * `static.attached-combat-tax`: "Enchanted creature can't attack or block unless its controller pays {3}." (CR 508.1d, 508.1h: a creature that can't attack unless a cost is paid,
 * whatever it attacks, the player not required to pay; CR 509.1c, 509.1d: the same for blocking, the cost of each blocker added up). "can't attack unless", "can't block unless" and "can't
 * attack or block unless" each read; the cost is whole generic mana. Not read: "{X}", colored mana, "for each", "its owner", "you pay", "enchanted creatures", a land, a missing period,
 * a duration, another sentence after it.
 */
export const STATIC_ATTACHED_COMBAT_TAX = defineRule<IrStatic>({
  id: 'static.attached-combat-tax',
  family: 'static',
  leading: ['enchanted', 'equipped'],
  cites: [
    'CR 508.1d (Declare Attackers Step)',
    'CR 508.1h (Declare Attackers Step)',
    'CR 509.1c (Declare Blockers Step)',
    'CR 509.1d (Declare Blockers Step)',
    'CR 303.4b (Enchantments)',
  ],
  examples: [
    "Enchanted creature can't attack or block unless its controller pays {3}.",
    'Enchanted creature can’t attack or block unless its controller pays {3}.',
    "Enchanted creature can't attack unless its controller pays {2}.",
    "Enchanted creature can't block unless its controller pays {1}.",
    "Equipped creature can't attack or block unless its controller pays {3}.",
  ],
  rejects: [
    "Enchanted creature can't attack or block unless its controller pays {3}",
    "Enchanted creature can't attack or block unless its controller pays {X}.",
    "Enchanted creature can't attack or block unless its controller pays {W}.",
    "Enchanted creature can't attack or block unless its controller pays {0}.",
    "Enchanted creature can't attack or block unless its owner pays {3}.",
    "Enchanted creature can't attack or block unless you pay {3}.",
    "Enchanted creature can't attack or block unless its controller pays {3} for each creature.",
    "Enchanted creature can't attack or block unless its controller pays {3} this turn.",
    "Enchanted land can't attack or block unless its controller pays {3}.",
    "Enchanted legendary creature can't attack or block unless its controller pays {3}.",
    "Enchanted creature can't attack or block.",
  ],
  parse: (ctx, pos) => {
    const id = 'static.attached-combat-tax';
    const r = sequence(
      quiet(family<IrNoun>('noun', { only: ['noun.attached-permanent'] })),
      pattern(/ can['’]t (attack or block|attack|block) unless its controller pays /iu),
      pattern(/\{([1-9]\d*)\}/),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [noun, verb, amount] = r.value;
    if (!plainCreatureHost(noun)) return fail(ctx, pos);
    const what = (verb[1] ?? '').toLowerCase();
    return {
      ok: true,
      value: staticOf(
        id,
        noun,
        [
          {
            kind: 'attachedCombatTax',
            amount: Number(amount[1]),
            attack: what !== 'block',
            block: what !== 'attack',
          },
        ],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

/**
 * `static.attached-ability-cost-increase`: "Activated abilities of enchanted creature cost {3} more to activate." (CR 601.2f, 602.2b: the increase is part of the total cost of each
 * activation, whoever activates it; CR 605.1a: a mana ability is an activated ability, so it costs more too). Whole generic mana only. Not read: "{X}", colored mana, "less", "abilities
 * your opponents activate", "enchanted creatures", a land, a missing "to activate", a missing period.
 */
export const STATIC_ATTACHED_ABILITY_COST_INCREASE = defineRule<IrStatic>({
  id: 'static.attached-ability-cost-increase',
  family: 'static',
  leading: ['activated'],
  cites: [
    'CR 601.2f (Casting Spells)',
    'CR 602.2b (Activating Activated Abilities)',
    'CR 605.1a (Mana Abilities)',
    'CR 303.4b (Enchantments)',
  ],
  examples: [
    'Activated abilities of enchanted creature cost {3} more to activate.',
    'Activated abilities of enchanted creature cost {2} more to activate.',
    'Activated abilities of equipped creature cost {1} more to activate.',
  ],
  rejects: [
    'Activated abilities of enchanted creature cost {3} more to activate',
    'Activated abilities of enchanted creature cost {X} more to activate.',
    'Activated abilities of enchanted creature cost {R} more to activate.',
    'Activated abilities of enchanted creature cost {0} more to activate.',
    'Activated abilities of enchanted creature cost {3} less to activate.',
    'Activated abilities of enchanted creature cost {3} more to cast.',
    'Activated abilities of enchanted land cost {3} more to activate.',
    'Activated abilities of enchanted creatures cost {3} more to activate.',
    "Activated abilities of enchanted creature can't be activated.",
  ],
  parse: (ctx, pos) => {
    const id = 'static.attached-ability-cost-increase';
    const r = sequence(
      literal('activated abilities of '),
      quiet(family<IrNoun>('noun', { only: ['noun.attached-permanent'] })),
      literal(' cost '),
      pattern(/\{([1-9]\d*)\}/),
      literal(' more to activate'),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, noun, , amount] = r.value;
    if (!plainCreatureHost(noun)) return fail(ctx, pos);
    return {
      ok: true,
      value: staticOf(
        id,
        noun,
        [{ kind: 'attachedAbilityCostIncrease', amount: Number(amount[1]) }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

export const ATTACHED_TAXES_STATIC_RULES = [
  STATIC_ATTACHED_COMBAT_TAX,
  STATIC_ATTACHED_ABILITY_COST_INCREASE,
].map(quietly);
