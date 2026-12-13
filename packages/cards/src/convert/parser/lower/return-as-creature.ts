/**
 * Lowering of "Return up to X target ... cards from your graveyard to the battlefield. If X is 6 or more, those permanents are 4/4 creatures in addition to their other types."
 * (Dance of the Manse; CR 107.3a, 205.1b, 613.4b, 400.7): the return the clause reads is lowered as it always is, and each `moveToZone` onto the battlefield it makes is copied with the
 * engine's `asCreature` (the permanents enter as creatures, they do not become creatures later) for the case the X announced for the spell is at least the number the text names:
 * a `conditional` on `xAtLeast` between the two. Only a spell with an {X} in its cost; any move that does not go to the battlefield refuses the whole clause (nothing is dropped).
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { type Effects, failure } from './clauses';
import { missingFeatures } from './features';
import type { LowerContext, LowerResult } from './types';

function numberArg(clause: IrClause, name: string): number | undefined {
  const a = clause.args[name];
  return a?.kind === 'number' ? a.value : undefined;
}

/** `base` lowers the clause without the creature words (the ordinary return). */
export function lowerReturnAsCreature(
  clause: IrClause,
  ctx: LowerContext,
  base: (plain: IrClause) => LowerResult<Effects>,
): LowerResult<Effects> {
  const atLeast = numberArg(clause, 'asCreatureIfXAtLeast');
  const power = numberArg(clause, 'asCreaturePower');
  const toughness = numberArg(clause, 'asCreatureToughness');
  if (atLeast === undefined || power === undefined || toughness === undefined) {
    return failure(clause);
  }
  const blocked = missingFeatures(['ability:moveAsCreature', 'condition:xAtLeast']);
  if (blocked.length > 0) return failure(clause, blocked);
  // The X is the one announced for the spell (CR 107.3a): there is none in an ability.
  if (ctx.owner !== 'spell' || atLeast < 1) return failure(clause);
  const {
    asCreatureIfXAtLeast: _atLeast,
    asCreaturePower: _power,
    asCreatureToughness: _toughness,
    ...rest
  } = clause.args;
  void _atLeast;
  void _power;
  void _toughness;
  const plain = base({ ...clause, args: rest });
  if (!plain.ok) return plain;
  if (plain.value.length === 0) return failure(clause);
  const creatures: Effect[] = [];
  for (const effect of plain.value) {
    if (
      effect.kind !== 'moveToZone' ||
      effect.to !== 'battlefield' ||
      effect.asAura !== undefined ||
      effect.attachTo !== undefined ||
      effect.faceDownAs !== undefined ||
      effect.transformed === true ||
      effect.objects.kind === 'choose'
    ) {
      return failure(clause);
    }
    creatures.push({ ...effect, asCreature: { power, toughness } });
  }
  ctx.usesX = true;
  const choice = (effects: readonly Effect[]): Effect =>
    effects.length === 1 && effects[0] !== undefined
      ? effects[0]
      : { kind: 'sequence', effects: [...effects] };
  return {
    ok: true,
    value: [
      {
        kind: 'conditional',
        condition: { kind: 'xAtLeast', value: atLeast },
        effect: choice(creatures),
        else: choice(plain.value),
      },
    ],
    rule: clause.rule,
  };
}
