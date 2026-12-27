/**
 * Lowering of group E1 (Dennick, Pious Apprentice): "Cards in graveyards can't be the targets of spells or abilities." (CR 115.1, 604.1): the engine's static
 * `graveyardCardsCantBeTargeted`.
 */
import type { Ability, CardType, Color, SourceQuality } from '@commander-arena/engine';
import type { IrAbility, IrSourceQuality, IrStaticEffect } from '../ir/types';
import { type FeatureRef, missingFeatures } from './features';
import type { LowerFailure, LowerResult } from './types';

type Static = Extract<IrAbility, { kind: 'static' }>;

export const isGraveyardUntargetable = (effect: IrStaticEffect): boolean =>
  effect.kind === 'graveyardCardsCantBeTargeted';

function failed(node: Static, needs: readonly FeatureRef[] = []): LowerFailure {
  return { ok: false, needs, at: node.span, rule: node.rule };
}

/** The statement is the one whole sentence: one effect, no condition or second part. */
export function lowerGraveyardUntargetable(ability: Static): LowerResult<readonly Ability[]> {
  const { statement } = ability;
  const [effect, ...more] = statement.effects;
  if (
    effect === undefined ||
    effect.kind !== 'graveyardCardsCantBeTargeted' ||
    more.length > 0 ||
    statement.also !== undefined ||
    statement.condition !== undefined
  ) {
    return failed(ability);
  }
  const needed = missingFeatures(['ability:static', 'static:graveyardCardsCantBeTargeted']);
  if (needed.length > 0) return failed(ability, needed);
  return {
    ok: true,
    value: [{ kind: 'static', static: { kind: 'graveyardCardsCantBeTargeted' } }],
    rule: ability.rule,
  };
}

export const isHexproofWardStripper = (effect: IrStaticEffect): boolean =>
  effect.kind === 'opposingCreaturesLoseHexproofAndWard';

/** Nowhere to Run (CR 702.11e, 702.21a): one whole line, the engine's static of the permanent. */
export function lowerHexproofWardStripper(ability: Static): LowerResult<readonly Ability[]> {
  const { statement } = ability;
  const [effect, ...more] = statement.effects;
  if (
    effect === undefined ||
    effect.kind !== 'opposingCreaturesLoseHexproofAndWard' ||
    more.length > 0 ||
    statement.also !== undefined ||
    statement.condition !== undefined
  ) {
    return failed(ability);
  }
  const needed = missingFeatures(['ability:static', 'static:opposingCreaturesLoseHexproofAndWard']);
  if (needed.length > 0) return failed(ability, needed);
  return {
    ok: true,
    value: [{ kind: 'static', static: { kind: 'opposingCreaturesLoseHexproofAndWard' } }],
    rule: ability.rule,
  };
}

export const isAttachedUntargetable = (effect: IrStaticEffect): boolean =>
  effect.kind === 'attachedCantBeTargetedByOpponents';

/** Shielding Plax (CR 115.1, 303.4b): one whole sentence, the engine's static of the Aura. */
export function lowerAttachedUntargetable(ability: Static): LowerResult<readonly Ability[]> {
  const { statement } = ability;
  const [effect, ...more] = statement.effects;
  if (
    effect === undefined ||
    effect.kind !== 'attachedCantBeTargetedByOpponents' ||
    more.length > 0 ||
    statement.also !== undefined ||
    statement.condition !== undefined
  ) {
    return failed(ability);
  }
  const needed = missingFeatures(['ability:static', 'static:attachedCantBeTargetedByOpponents']);
  if (needed.length > 0) return failed(ability, needed);
  return {
    ok: true,
    value: [{ kind: 'static', static: { kind: 'attachedCantBeTargetedByOpponents' } }],
    rule: ability.rule,
  };
}

export const isSourceUntargetable = (effect: IrStaticEffect): boolean =>
  effect.kind === 'cantBeTargetedBySources';

const COLOR_LETTER: Readonly<Record<string, Color>> = {
  white: 'W',
  blue: 'U',
  black: 'B',
  red: 'R',
  green: 'G',
};

function qualityOf(quality: IrSourceQuality | undefined): SourceQuality | undefined {
  if (quality === undefined) return undefined;
  const letters = (words: readonly string[] | undefined) =>
    words?.map((w) => COLOR_LETTER[w.toLowerCase()]).filter((c): c is Color => c !== undefined);
  const colors = letters(quality.colors);
  const notColors = letters(quality.notColors);
  const types = quality.types?.map((t) => t.toLowerCase() as CardType);
  return {
    ...(colors === undefined ? {} : { colors }),
    ...(notColors === undefined ? {} : { notColors }),
    ...(types === undefined ? {} : { types }),
  };
}

/** Gaea's Revenge, Thrun (CR 115.1, 105.2): one whole sentence, the engine's static of the permanent itself. */
export function lowerSourceUntargetable(ability: Static): LowerResult<readonly Ability[]> {
  const { statement } = ability;
  const [effect, ...more] = statement.effects;
  if (
    effect === undefined ||
    effect.kind !== 'cantBeTargetedBySources' ||
    more.length > 0 ||
    statement.also !== undefined ||
    statement.condition !== undefined
  ) {
    return failed(ability);
  }
  const needed = missingFeatures(['ability:static', 'static:cantBeTargetedBySources']);
  if (needed.length > 0) return failed(ability, needed);
  const spells = qualityOf(effect.spells);
  const abilities = qualityOf(effect.abilities);
  return {
    ok: true,
    value: [
      {
        kind: 'static',
        static: {
          kind: 'cantBeTargetedBySources',
          ...(spells === undefined ? {} : { spells }),
          ...(abilities === undefined ? {} : { abilities }),
          ...(effect.opponentsOnly === true ? { opponentsOnly: true as const } : {}),
        },
      },
    ],
    rule: ability.rule,
  };
}

export const isTypedActivationLock = (effect: IrStaticEffect): boolean =>
  effect.kind === 'cantActivateTypedAbilities';

/** Null Rod, Linvala (CR 602.5, 605.1a, 109.2): one whole sentence, the engine's static of the permanent. */
export function lowerTypedActivationLock(ability: Static): LowerResult<readonly Ability[]> {
  const { statement } = ability;
  const [effect, ...more] = statement.effects;
  if (
    effect === undefined ||
    effect.kind !== 'cantActivateTypedAbilities' ||
    more.length > 0 ||
    statement.also !== undefined ||
    statement.condition !== undefined
  ) {
    return failed(ability);
  }
  const needed = missingFeatures(['ability:static', 'static:cantActivateTypedAbilities']);
  if (needed.length > 0) return failed(ability, needed);
  return {
    ok: true,
    value: [
      {
        kind: 'static',
        static: {
          kind: 'cantActivateTypedAbilities',
          types: effect.types.map((t) => t.toLowerCase() as CardType),
          ...(effect.opponentsOnly === true ? { opponentsOnly: true as const } : {}),
        },
      },
    ],
    rule: ability.rule,
  };
}

/** Features the lowerings of this file can name, for the dimension test. */
export const GRAVEYARD_UNTARGETABLE_NEEDS: readonly FeatureRef[] = [
  'ability:static',
  'static:graveyardCardsCantBeTargeted',
  'static:opposingCreaturesLoseHexproofAndWard',
  'static:attachedCantBeTargetedByOpponents',
  'static:cantBeTargetedBySources',
  'static:cantActivateTypedAbilities',
];
