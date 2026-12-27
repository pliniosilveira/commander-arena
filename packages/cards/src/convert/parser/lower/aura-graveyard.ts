/**
 * Lowerings of the Aura that returns the card it enchants (issue 89, Animate Dead; CR 702.5a, 613.1f, 400.7, 303.4, 701.21a): the engine's `replaceEnchant`, the `moveToZone` of the
 * enchanted card with `putWithSource` followed by `attach`, and the `sacrifice` of what the Aura put onto the battlefield by its controller. They are read in the abilities of an Aura, where
 * "enchanted creature" and "this Aura" are what the engine names `attached` and `this`; the engine's `validateCard` checks that the leaves ability has the enters ability it is linked to.
 */
import type { Effect, Keyword } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { lowerEnchantFilter } from './attachments';
import { arg, type Effects, failure } from './clauses';
import { lowerCost } from './costs';
import type { FeatureRef } from './features';
import type { LowerContext, Lowering } from './types';

/** An ability of an Aura, read in the body of a triggered ability about the Aura itself. */
const inAnAura = (ctx: LowerContext): boolean =>
  ctx.owner === 'ability' && ctx.faceSubtypes.includes('Aura') && !ctx.selfGone;

export const AURA_SWAPS_ENCHANT: Lowering<IrClause, Effects> = {
  head: 'replaceEnchant',
  id: 'lower.aura-swaps-enchant',
  needs: ['effect:replaceEnchant', 'ability:keyword', 'keyword:enchant'],
  lower(clause, ctx) {
    const loses = arg(clause, 'loses');
    const gains = arg(clause, 'gains');
    if (loses?.kind !== 'noun' || gains?.kind !== 'noun' || !inAnAura(ctx) || !ctx.itIsSelf) {
      return failure(clause);
    }
    const lost = lowerEnchantFilter(loses);
    if (!lost.ok) return lost;
    const gained = lowerEnchantFilter(gains);
    if (!gained.ok) return gained;
    const effect: Effect = {
      kind: 'replaceEnchant',
      objects: { kind: 'this' },
      loses: { kind: 'enchant', filter: lost.value } satisfies Keyword,
      gains: { kind: 'enchant', filter: gained.value } satisfies Keyword,
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/**
 * `it becomes an Aura with "enchant creature put onto the battlefield with ~."` (Necromancy; CR 303.4, 702.5a, 613.1d, 613.1f): the engine's `becomeAura` of `this`, read in the ability of a
 * permanent about itself (not once it has left: its source is gone).
 */
export const IT_BECOMES_AURA: Lowering<IrClause, Effects> = {
  head: 'becomeAura',
  id: 'lower.it-becomes-aura',
  needs: ['effect:becomeAura', 'ability:keyword', 'keyword:enchant'],
  lower(clause, ctx) {
    const enchant = arg(clause, 'enchant');
    if (enchant?.kind !== 'noun' || ctx.owner !== 'ability' || ctx.selfGone || !ctx.itIsSelf) {
      return failure(clause);
    }
    const filter = lowerEnchantFilter(enchant);
    if (!filter.ok) return filter;
    const effect: Effect = {
      kind: 'becomeAura',
      objects: { kind: 'this' },
      enchant: { kind: 'enchant', filter: filter.value } satisfies Keyword,
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

export const RETURN_ENCHANTED_CARD_ATTACH: Lowering<IrClause, Effects> = {
  head: 'returnEnchantedCardAttach',
  id: 'lower.return-enchanted-card-attach',
  needs: ['effect:moveToZone', 'effect:attach', 'ability:putWithSource'],
  lower(clause, ctx) {
    if (!inAnAura(ctx)) return failure(clause);
    const effects: Effect[] = [
      {
        kind: 'moveToZone',
        objects: { kind: 'attached' },
        to: 'battlefield',
        controller: 'you',
        putWithSource: true,
        // Dance of the Dead: "return enchanted creature card to the battlefield tapped under your control".
        ...(clause.args.tapped?.kind === 'flag' ? { tapped: true as const } : {}),
      },
      { kind: 'attach', object: { kind: 'this' }, to: { kind: 'moved' } },
    ];
    return { ok: true, value: effects, rule: clause.rule };
  },
};

export const SACRIFICE_LINKED_CREATURE: Lowering<IrClause, Effects> = {
  head: 'sacrificeLinkedCreature',
  id: 'lower.sacrifice-linked-creature',
  needs: ['effect:sacrifice', 'selector:putWithThis'],
  lower(clause, ctx) {
    // The ability of a permanent that has left (an Aura, or an enchantment that becomes one, Necromancy): its source is gone (`selfGone` is not asked), the creature is not. The engine's
    // `validateCard` checks that the face has the ability that put the creature there.
    if (ctx.owner !== 'ability') return failure(clause);
    const effect: Effect = {
      kind: 'sacrifice',
      objects: { kind: 'putWithThis' },
      byController: true,
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/**
 * "Exile the creature put onto the battlefield with ~" (Diabolic Servitude, CR 607.2, 400.7, 603.10a): the engine's `exile` of `putWithThis`, in an ability of a permanent (even one that
 * has left: its source is gone, the creature is not). The face's link (`moveToZone.putWithSource` in the ability that put the creature there) is made by the face's pass (`link-put-with.ts`).
 */
export const EXILE_PUT_WITH_SELF: Lowering<IrClause, Effects> = {
  head: 'exilePutWithSelf',
  id: 'lower.exile-put-with-self',
  needs: ['effect:exile', 'selector:putWithThis'],
  lower(clause, ctx) {
    if (ctx.owner !== 'ability') return failure(clause);
    const effect: Effect = { kind: 'exile', objects: { kind: 'putWithThis' } };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/**
 * "For each Aura and Equipment you control, you may attach it to a creature you control." (Inventory Management; CR 608.2c, 701.3a): the engine's `forEachObject` of the Auras and
 * Equipment the controller has, each with a choice of up to one creature they control (none: it stays) and an `attach` of the one gone through to it. Read in a spell or in an ability
 * of a permanent, as any instruction.
 */
export const FOR_EACH_ATTACHMENT_ATTACH: Lowering<IrClause, Effects> = {
  head: 'forEachAttachmentAttach',
  id: 'lower.for-each-attachment-attach',
  needs: [
    'effect:forEachObject',
    'effect:chooseObjects',
    'effect:attach',
    'selector:chosen',
    'selector:moved',
  ],
  lower(clause) {
    const effect: Effect = {
      kind: 'forEachObject',
      objects: {
        kind: 'each',
        filter: {
          zone: 'battlefield',
          controller: 'you',
          anyOf: [{ subtypes: ['Aura'] }, { subtypes: ['Equipment'] }],
        },
      },
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'chooseObjects',
            id: 'host',
            filter: { zone: 'battlefield', types: ['creature'], controller: 'you' },
            count: 1,
          },
          { kind: 'attach', object: { kind: 'moved' }, to: { kind: 'chosen', id: 'host' } },
        ],
      },
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/**
 * "That player may pay {1}{B}. If the player does, untap that creature" (Dance of the Dead; CR 118.3, 608.2d): the engine's `mayPay` asked of the player of the trigger (the controller of the
 * enchanted creature), untapping the creature the Aura enchants.
 */
export const THAT_PLAYER_MAY_PAY_UNTAP: Lowering<IrClause, Effects> = {
  head: 'thatPlayerMayPayUntap',
  id: 'lower.that-player-may-pay-untap',
  needs: ['effect:mayPay', 'effect:untap', 'selector:triggerPlayer'],
  lower(clause, ctx) {
    const offer = arg(clause, 'cost');
    if (!inAnAura(ctx) || offer?.kind !== 'costList') return failure(clause);
    const [only, ...more] = offer.costs;
    if (only === undefined || more.length > 0) return failure(clause);
    const cost = lowerCost(only, { hybrid: true });
    if (!cost.ok || cost.value.kind !== 'mana') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'mayPay',
          cost: [cost.value],
          by: { kind: 'triggerPlayer' },
          effect: { kind: 'untap', objects: { kind: 'attached' } },
        },
      ],
      rule: clause.rule,
    };
  },
};

export const AURA_GRAVEYARD_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  THAT_PLAYER_MAY_PAY_UNTAP,
  AURA_SWAPS_ENCHANT,
  IT_BECOMES_AURA,
  RETURN_ENCHANTED_CARD_ATTACH,
  SACRIFICE_LINKED_CREATURE,
  EXILE_PUT_WITH_SELF,
  FOR_EACH_ATTACHMENT_ATTACH,
];

/** Features the lowerings of this file can name, for the dimension test. */
export const AURA_GRAVEYARD_NEEDS: readonly FeatureRef[] = [
  'effect:replaceEnchant',
  'effect:becomeAura',
  'effect:moveToZone',
  'effect:attach',
  'effect:forEachObject',
  'effect:chooseObjects',
  'selector:chosen',
  'selector:moved',
  'effect:sacrifice',
  'effect:exile',
  'selector:putWithThis',
  'selector:putWithSource',
  'ability:putWithSource',
  'ability:keyword',
  'keyword:enchant',
  'condition:thisOnBattlefield',
];
