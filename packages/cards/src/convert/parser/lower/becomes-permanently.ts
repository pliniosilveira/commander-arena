/**
 * Lowering of "Target artifact becomes an artifact creature." (Tezzeret, Betrayer of Flesh, issue 128; CR 205.1b, 611.2a, 613.1d): the engine's additive `setTypes` of what the operand names,
 * with the duration `permanent` (no end but the permanent leaving the battlefield, CR 400.7).
 */
import type { Subtype } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, eachObject, failure } from './clauses';
import type { Lowering } from './types';

/**
 * "Target attacking Vampire becomes a Demon in addition to its other types." (Clavileño, First of the Blessed; CR 205.3d, 611.2a, 613.1d): the engine's additive `setTypes` of the creature
 * types, with the duration `permanent`.
 */
export const BECOMES_CREATURE_TYPE_PERMANENTLY: Lowering<IrClause, Effects> = {
  head: 'becomesCreatureTypePermanently',
  id: 'lower.becomes-creature-type-permanently',
  needs: ['effect:setTypes'],
  lower(clause, ctx) {
    const types = arg(clause, 'types');
    if (types?.kind !== 'typeList' || types.subtypes.length === 0) return failure(clause);
    const made = eachObject(
      clause,
      ctx,
      (objects) => ({
        kind: 'setTypes',
        objects,
        subtypes: types.subtypes as Subtype[],
        additive: true,
        duration: 'permanent',
      }),
      'objects',
    );
    return made.ok && made.value.length === 1 ? made : failure(clause);
  },
};

/**
 * "You may have target noncreature artifact you control become a 0/0 artifact creature." (Workshop Elders; CR 205.1b, 611.2a, 611.2c, 613.1d, 613.4b): the engine's additive `setTypes` with its base
 * power and toughness (`basePt`) and the duration `permanent`, for the one permanent the target names; "if you do" reads it as done (`performed`).
 */
export const HAVE_BECOME_ARTIFACT_CREATURE_PERMANENTLY: Lowering<IrClause, Effects> = {
  head: 'haveBecomeArtifactCreaturePermanently',
  id: 'lower.have-become-artifact-creature-permanently',
  needs: ['effect:setTypes'],
  lower(clause, ctx) {
    const base = arg(clause, 'basePt');
    if (base?.kind !== 'basePt') return failure(clause);
    const made = eachObject(clause, ctx, (objects) => ({
      kind: 'setTypes',
      objects,
      types: ['artifact', 'creature'],
      additive: true,
      basePt: { power: base.power, toughness: base.toughness },
      duration: 'permanent',
    }));
    return made.ok && made.value.length === 1 ? made : failure(clause);
  },
};

/**
 * "It becomes a 4/4 Ape creature." (Hidden Gibbons; CR 205.1a, 611.2a, 613.1d, 613.4b): the engine's `setTypes` of the creature type, with the creature types, the base power and toughness
 * (`basePt`) and the duration `permanent`; the card types it had are replaced, not added to.
 */
export const BECOMES_CREATURE_PERMANENTLY: Lowering<IrClause, Effects> = {
  head: 'becomesCreaturePermanently',
  id: 'lower.becomes-creature-permanently',
  needs: ['effect:setTypes'],
  lower(clause, ctx) {
    const types = arg(clause, 'types');
    const base = arg(clause, 'basePt');
    if (types?.kind !== 'typeList' || types.subtypes.length === 0 || base?.kind !== 'basePt') {
      return failure(clause);
    }
    const made = eachObject(
      clause,
      ctx,
      (objects) => ({
        kind: 'setTypes',
        objects,
        types: ['creature'],
        subtypes: types.subtypes as Subtype[],
        basePt: { power: base.power, toughness: base.toughness },
        duration: 'permanent',
      }),
      'objects',
    );
    return made.ok && made.value.length === 1 ? made : failure(clause);
  },
};

export const BECOMES_PERMANENTLY_LOWERINGS = [
  BECOMES_CREATURE_PERMANENTLY,
  HAVE_BECOME_ARTIFACT_CREATURE_PERMANENTLY,
  BECOMES_CREATURE_TYPE_PERMANENTLY,
];
