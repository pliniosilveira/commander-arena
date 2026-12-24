/**
 * Lowering of "Target artifact becomes an artifact creature." (Tezzeret, Betrayer of Flesh, issue 128; CR 205.1b, 611.2a, 613.1d): the engine's additive `setTypes` of what the operand names,
 * with the duration `permanent` (no end but the permanent leaving the battlefield, CR 400.7).
 */
import type { Subtype } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, eachObject, failure } from './clauses';
import type { Lowering } from './types';

export const BECOMES_ARTIFACT_CREATURE_PERMANENTLY: Lowering<IrClause, Effects> = {
  head: 'becomesArtifactCreaturePermanently',
  id: 'lower.becomes-artifact-creature-permanently',
  needs: ['effect:setTypes'],
  lower(clause, ctx) {
    const made = eachObject(clause, ctx, (objects) => ({
      kind: 'setTypes',
      objects,
      types: ['artifact', 'creature'],
      additive: true,
      duration: 'permanent',
    }));
    return made.ok && made.value.length === 1 ? made : failure(clause);
  },
};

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
 * "Target creature becomes an artifact in addition to its other types." (Memnarch; CR 205.1b, 611.2a, 613.1d): the engine's additive `setTypes` of the card type artifact, with the duration
 * `permanent`.
 */
export const BECOMES_ARTIFACT_PERMANENTLY: Lowering<IrClause, Effects> = {
  head: 'becomesArtifactPermanently',
  id: 'lower.becomes-artifact-permanently',
  needs: ['effect:setTypes'],
  lower(clause, ctx) {
    const made = eachObject(
      clause,
      ctx,
      (objects) => ({
        kind: 'setTypes',
        objects,
        types: ['artifact'],
        additive: true,
        duration: 'permanent',
      }),
      'objects',
    );
    return made.ok && made.value.length === 1 ? made : failure(clause);
  },
};

export const BECOMES_PERMANENTLY_LOWERINGS = [
  HAVE_BECOME_ARTIFACT_CREATURE_PERMANENTLY,
  BECOMES_ARTIFACT_CREATURE_PERMANENTLY,
  BECOMES_CREATURE_TYPE_PERMANENTLY,
  BECOMES_ARTIFACT_PERMANENTLY,
];
