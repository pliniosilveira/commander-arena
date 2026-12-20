/**
 * Lowerings of the Planeswalker Party deck (issue 132, Jaya's Phoenix, Leori, Repeated Reverberation).
 */
import type { Effect, ObjectFilter } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { amountArg, arg, type Effects, failure } from './clauses';
import type { Lowering } from './types';

const flagged = (clause: IrClause, name: string): boolean => {
  const a = arg(clause, name);
  return a?.kind === 'flag' && a.value;
};

/** "Copy the next loyalty ability ...", "... whenever you activate an ability of a planeswalker of that type, copy that ability", "... copy that spell or ability twice": the engine's `delayedCopy`. */
const DELAYED_COPY: Lowering<IrClause, Effects> = {
  head: 'delayedCopy',
  id: 'lower.delayed-copy',
  needs: ['effect:delayedCopy', 'effect:copySpell'],
  lower(clause) {
    const casts: ObjectFilter[] = [
      ...(flagged(clause, 'instant')
        ? [{ types: ['instant' as const], stackKind: 'spell' as const }]
        : []),
      ...(flagged(clause, 'sorcery')
        ? [{ types: ['sorcery' as const], stackKind: 'spell' as const }]
        : []),
    ];
    // Flamehold Grappler (CR 707.10f): the next spell of any kind.
    if (flagged(clause, 'anySpell')) {
      casts.push({ stackKind: 'spell' });
    }
    // Magus Lucea Kane (CR 107.3): the spell has {X} in its mana cost, the ability {X} in its activation cost.
    if (flagged(clause, 'xSpell')) {
      casts.push({ stackKind: 'spell', xInManaCost: true });
    }
    const ofChosenType = flagged(clause, 'ofChosenType');
    const loyalty = flagged(clause, 'loyalty');
    const xCost = flagged(clause, 'xActivation');
    if (!ofChosenType && !loyalty && !xCost && casts.length === 0) return failure(clause);
    const effect: Effect = {
      kind: 'delayedCopy',
      ...(casts.length === 0 ? {} : { casts }),
      ...(ofChosenType || loyalty || xCost
        ? {
            activation: {
              ...(loyalty ? { loyalty: true as const } : {}),
              ...(ofChosenType ? { ofChosenType: true as const } : {}),
              ...(xCost ? { xCost: true as const } : {}),
            },
          }
        : {}),
      ...(flagged(clause, 'twice') ? { count: 2 } : {}),
      ...(flagged(clause, 'repeat') ? { repeat: true as const } : {}),
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/** "Choose a planeswalker type": the engine's `chooseCreatureType` over the planeswalker types. */
const CHOOSE_PLANESWALKER_TYPE: Lowering<IrClause, Effects> = {
  head: 'choosePlaneswalkerType',
  id: 'lower.choose-planeswalker-type',
  needs: ['effect:chooseCreatureType'],
  lower: (clause) => ({
    ok: true,
    value: [{ kind: 'chooseCreatureType', planeswalker: true }],
    rule: clause.rule,
  }),
};

/** "Choose a nonbasic land type": the engine's `chooseCreatureType` over the land types that are not basic (CR 205.3i). */
const CHOOSE_NONBASIC_LAND_TYPE: Lowering<IrClause, Effects> = {
  head: 'chooseNonbasicLandType',
  id: 'lower.choose-nonbasic-land-type',
  needs: ['effect:chooseCreatureType', 'selector:chooseLandType'],
  lower: (clause) => ({
    ok: true,
    value: [{ kind: 'chooseCreatureType', landType: 'nonbasic' }],
    rule: clause.rule,
  }),
};

/** "Choose a permanent type": the engine's `chooseCreatureType` over the permanent types (CR 110.4). */
const CHOOSE_PERMANENT_TYPE: Lowering<IrClause, Effects> = {
  head: 'choosePermanentType',
  id: 'lower.choose-permanent-type',
  needs: ['effect:chooseCreatureType', 'selector:choosePermanentType'],
  lower: (clause) => ({
    ok: true,
    value: [{ kind: 'chooseCreatureType', permanentType: true }],
    rule: clause.rule,
  }),
};

/** "Until your next turn, whenever a creature an opponent controls attacks, it gets -N/-M until end of turn": the engine's `delayedAttackerPump` (the numbers are what the creature loses). */
const DELAYED_ATTACKER_PUMP: Lowering<IrClause, Effects> = {
  head: 'delayedAttackerPump',
  id: 'lower.delayed-attacker-pump',
  needs: ['effect:delayedAttackerPump'],
  lower(clause, ctx) {
    const power = amountArg(clause, 'power', ctx);
    const toughness = amountArg(clause, 'toughness', ctx);
    if (!power.ok) return power;
    if (!toughness.ok) return toughness;
    if (typeof power.value !== 'number' || typeof toughness.value !== 'number') {
      return failure(clause);
    }
    return {
      ok: true,
      value: [
        {
          kind: 'delayedAttackerPump',
          power: -power.value,
          toughness: -toughness.value,
          // Jace, Reality Sculptor (CR 508.1b): "whenever a creature attacks you or a planeswalker you control".
          ...(clause.args.atYou !== undefined ? { at: 'youOrPlaneswalkers' as const } : {}),
        },
      ],
      rule: clause.rule,
    };
  },
};

export const COPY_LOYALTY_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  DELAYED_ATTACKER_PUMP,
  DELAYED_COPY,
  CHOOSE_PLANESWALKER_TYPE,
  CHOOSE_NONBASIC_LAND_TYPE,
  CHOOSE_PERMANENT_TYPE,
];
