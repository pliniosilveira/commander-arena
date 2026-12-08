/**
 * Lowering of Tibalt, Cosmic Impostor's "As ~ enters, you get an emblem with ..." (CR 114.1, 114.2, 614.12, unchecked: the CR text was not at hand): the engine's `asEntersEmblem`, with the
 * abilities of the quotes lowered as the emblem of `effect.get-emblem` is, and the quoted text as the emblem shows it.
 */
import type { Ability } from '@commander-arena/engine';
import type { IrAbility } from '../ir/types';
import { arg, failure } from './clauses';
import { type FeatureRef, missingFeatures } from './features';
import { lowerEmblemAbilities } from './planeswalker';
import { type LowerResult, newContext } from './types';

type Replacement = Extract<IrAbility, { kind: 'replacement' }>;

export function lowerEntersEmblem(ability: Replacement): LowerResult<readonly Ability[]> {
  const { event } = ability;
  const quoted = arg(event, 'emblem');
  if (quoted?.kind !== 'quoted') return failure(event);
  const blocked = missingFeatures(['ability:replacement', 'replacement:asEntersEmblem']);
  if (blocked.length > 0) return failure(event, blocked);
  const abilities = lowerEmblemAbilities(quoted, newContext('ability', []));
  if (!abilities.ok) return abilities;
  return {
    ok: true,
    value: [
      {
        kind: 'replacement',
        replacement: {
          kind: 'asEntersEmblem',
          abilities: [...abilities.value],
          text: quoted.text ?? '',
        },
      },
    ],
    rule: ability.rule,
  };
}

/** Features the lowering of this file can name, for the dimension test. */
export const ENTERS_EMBLEM_NEEDS: readonly FeatureRef[] = [
  'ability:replacement',
  'replacement:asEntersEmblem',
];
