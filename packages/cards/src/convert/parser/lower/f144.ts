/**
 * Clause lowerings of deck support issue 144. Same contract as effects.ts: each declares the engine features it needs and is checked before it runs.
 */
import { CARD_TYPES, type CardType } from '@commander-arena/engine';
import type { IrArg, IrClause } from '../ir/types';
import { amountArg, arg, type Effects, failure } from './clauses';
import { missingFeatures } from './features';
import type { LowerContext, Lowering, LowerResult } from './types';

/**
 * "If any of those cards remain exiled, put them into your graveyard." (Glimpse the Impossible; CR 400.7, 404.1, 608.2c): the engine's `moveToZone` of the cards the `exileTop` before it
 * exiled (`moved`) to the graveyard. In a delayed ability the engine binds them as the ability is created, and finds only those still in exile when it triggers. Only after such an exile.
 */
export const PUT_EXILED_INTO_GRAVEYARD: Lowering<IrClause, Effects> = {
  head: 'putExiledIntoGraveyard',
  id: 'lower.put-exiled-into-graveyard',
  needs: ['effect:moveToZone', 'effect:exileTop'],
  lower(clause, ctx) {
    if (ctx.exiled !== 'top') return failure(clause);
    return {
      ok: true,
      value: [{ kind: 'moveToZone', objects: { kind: 'moved' }, to: 'graveyard' }],
      rule: clause.rule,
    };
  },
};

/**
 * "If any of those cards remain exiled, return them to their owners' graveyards." (Mnemonic Betrayal; CR 400.7, 603.7c): the engine's `moveToZone` of the cards the exile before it moved
 * (`moved`) to the graveyard. In a delayed ability the engine binds them as the ability is created and finds only those still in exile. Only after such an exile.
 */
export const RETURN_EXILED_TO_GRAVEYARDS: Lowering<IrClause, Effects> = {
  head: 'returnExiledToGraveyards',
  id: 'lower.return-exiled-to-graveyards',
  needs: ['effect:moveToZone'],
  lower(clause, ctx) {
    if (ctx.exiled !== 'cards') return failure(clause);
    return {
      ok: true,
      value: [{ kind: 'moveToZone', objects: { kind: 'moved' }, to: 'graveyard' }],
      rule: clause.rule,
    };
  },
};

/** The `castFree` of the Counterpoint reading of `CAST_CHOSEN_GRAVEYARD_SPELL`: the types the spell may have and the mana value of the target spell as the limit. */
function lowerByValueOfThatSpell(
  clause: IrClause,
  spells: IrArg,
  ctx: LowerContext,
): LowerResult<Effects> {
  const limit = amountArg(clause, 'valueLimit', ctx);
  if (!limit.ok) return limit;
  const blocked = missingFeatures(['ability:castFreeManaValueOfTarget']);
  if (blocked.length > 0) return failure(clause, blocked);
  // Only the target spell of an earlier sentence is "that spell" here: the limit must read a target.
  if (
    typeof limit.value !== 'object' ||
    limit.value.kind !== 'manaValueOf' ||
    limit.value.of.kind !== 'target'
  ) {
    return failure(clause);
  }
  if (spells.kind !== 'noun') return failure(clause);
  const types = (spells.filter.anyOf ?? []).flatMap((member) => member.types ?? []);
  if (
    types.length < 2 ||
    types.length !== (spells.filter.anyOf ?? []).length ||
    !types.every((t): t is CardType => (CARD_TYPES as readonly string[]).includes(t))
  ) {
    return failure(clause);
  }
  return {
    ok: true,
    value: [
      {
        kind: 'castFree',
        objects: {
          kind: 'choose',
          filter: {
            zone: 'graveyard',
            anyOf: types.map((t) => ({ types: [t] })),
            manaValueAtMost: limit.value,
          },
        },
      },
    ],
    rule: clause.rule,
  };
}

/**
 * "You may cast a spell with equal or lesser mana value from your hand without paying its mana cost" (Reinterpret; CR 608.2g, 118.9, 202.3, 608.2h): the engine's `castFree` of a choice
 * from the controller's hand (a card that is no land) whose limit is the mana value of the target spell an earlier sentence named, as it last was.
 */
function lowerHandByValueOfThatSpell(
  clause: IrClause,
  spells: IrArg,
  ctx: LowerContext,
): LowerResult<Effects> {
  const limit = amountArg(clause, 'valueLimit', ctx);
  if (!limit.ok) return limit;
  // Buster Sword (CR 608.2g, 118.9, 202.3, 510.2): "cast a spell from your hand with mana value less than or equal to that damage without paying its mana cost": the limit is the damage of
  // the event that caused the trigger, read by the engine as the effect starts.
  const byDamage = typeof limit.value === 'object' && limit.value.kind === 'triggerDamage';
  const blocked = missingFeatures(
    byDamage ? ['effect:castFree'] : ['ability:castFreeManaValueOfTarget'],
  );
  if (blocked.length > 0) return failure(clause, blocked);
  // Only the target spell of an earlier sentence is "that spell" here: the limit must read a target (or, said of the damage of a trigger, that damage).
  if (
    !byDamage &&
    (typeof limit.value !== 'object' ||
      limit.value.kind !== 'manaValueOf' ||
      limit.value.of.kind !== 'target')
  ) {
    return failure(clause);
  }
  if (spells.kind !== 'noun' || spells.filter.zone !== 'hand') return failure(clause);
  return {
    ok: true,
    value: [
      {
        kind: 'castFree',
        objects: {
          kind: 'choose',
          filter: { zone: 'hand', notTypes: ['land'], manaValueAtMost: limit.value },
        },
      },
    ],
    rule: clause.rule,
  };
}

/**
 * "You may cast an instant or sorcery spell from your graveyard with mana value 4 or less without paying its mana cost. If that spell would be put into your graveyard, exile it instead."
 * (Diviner of Mist, issue 102; CR 608.2g, 118.9, 614.1a): the engine's `castFree` of a choice from the controller's graveyard, with `exileInstead` for the rider. The engine asks the
 * controller (and the question may be declined), so the "you may" is that question and no `may` of its own (`acceptsOptional`).
 */
export const CAST_CHOSEN_GRAVEYARD_SPELL: Lowering<IrClause, Effects> = {
  head: 'castChosenGraveyardSpell',
  id: 'lower.cast-chosen-graveyard-spell',
  needs: ['effect:castFree', 'ability:castFreeFromGraveyard'],
  acceptsOptional: true,
  lower(clause, ctx) {
    // Counterpoint (CR 608.2g, 202.3, 608.2h): "cast a creature, instant, sorcery, or planeswalker spell from your graveyard with mana value less than or equal to that spell's mana value
    // without paying its mana cost": the limit is the mana value of the target spell an earlier sentence named, read by the engine as the effect starts.
    const spells = arg(clause, 'spells');
    if (spells !== undefined) {
      return spells.kind === 'noun' && spells.filter.zone === 'hand'
        ? lowerHandByValueOfThatSpell(clause, spells, ctx)
        : lowerByValueOfThatSpell(clause, spells, ctx);
    }
    const limit = arg(clause, 'limit');
    if (limit?.kind !== 'number') return failure(clause);
    const rider = arg(clause, 'exileInstead');
    return {
      ok: true,
      value: [
        {
          kind: 'castFree',
          objects: {
            kind: 'choose',
            filter: {
              zone: 'graveyard',
              anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }],
              manaValue: { cmp: 'atMost', value: limit.value },
            },
          },
          ...(rider === undefined ? {} : { exileInstead: true as const }),
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "You may cast an instant or sorcery spell with mana value less than or equal to the number of Spirits you control from a graveyard without paying its mana cost. If that spell would be
 * put into a graveyard, exile it instead." (Spectral Arcanist, issue 178; CR 608.2g, 118.9, 202.3, 404.1, 614.1a): the engine's `castFree` of a choice from the graveyards of every
 * player, with `exileInstead`; the limit is counted as the effect resolves. The question is the "you may" (`acceptsOptional`).
 */
export const CAST_ANY_GRAVEYARD_SPELL_SPIRITS: Lowering<IrClause, Effects> = {
  head: 'castAnyGraveyardSpellSpirits',
  id: 'lower.cast-any-graveyard-spell-spirits',
  needs: ['effect:castFree', 'ability:castFreeFromGraveyard', 'ability:castFreeAnyGraveyard'],
  acceptsOptional: true,
  lower(clause) {
    return {
      ok: true,
      value: [
        {
          kind: 'castFree',
          anyGraveyard: true,
          exileInstead: true,
          objects: {
            kind: 'choose',
            filter: {
              zone: 'graveyard',
              anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }],
              manaValueAtMost: {
                kind: 'countOf',
                filter: {
                  zone: 'battlefield',
                  types: ['creature'],
                  subtypes: ['Spirit'],
                  controller: 'you',
                },
              },
            },
          },
        },
      ],
      rule: clause.rule,
    };
  },
};

export const F144_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  PUT_EXILED_INTO_GRAVEYARD,
  RETURN_EXILED_TO_GRAVEYARDS,
  CAST_CHOSEN_GRAVEYARD_SPELL,
  CAST_ANY_GRAVEYARD_SPELL_SPIRITS,
];
