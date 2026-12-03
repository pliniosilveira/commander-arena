/**
 * Lowerings of group B of the Veloci-Ramp-Tor deck (issue 137): the target card of a permanent's linked exile put into its owner's graveyard.
 */
import type { IrClause } from '../ir/types';
import { amountArg, type Effects, eachObject, failure, operand } from './clauses';
import type { Lowering } from './types';

/**
 * "Put target card with mana value X exiled with ~ into its owner's graveyard" (CR 607.2a, 115.1, 400.3): the engine's `moveToZone` to the graveyard of the target card in exile, whose
 * slot (`exiledWithSource`) the noun declares. A noun that is not such a target is refused.
 */
const PUT_TARGET_EXILED_WITH_GRAVEYARD: Lowering<IrClause, Effects> = {
  head: 'putTargetExiledWithGraveyard',
  id: 'lower.put-target-exiled-with-graveyard',
  needs: ['effect:moveToZone', 'selector:target', 'selector:exiledWithSource'],
  lower(clause, ctx) {
    const objects = operand(clause, 'objects');
    if (
      objects?.kind !== 'noun' ||
      objects.det !== 'target' ||
      objects.filter.exiledWithSelf !== true
    ) {
      return failure(clause);
    }
    return eachObject(
      clause,
      ctx,
      (selected) => ({ kind: 'moveToZone', objects: selected, to: 'graveyard' }),
      'objects',
    );
  },
};

/**
 * "~ deals 2 damage to it" (CR 120.2, 120.3, 603.2): the engine's `dealDamage`, from the source of the ability, to the object that caused the trigger (`triggerSubject`). "It" is read only
 * as that object, never as the source itself, which is why the clause has a verb of its own (`dealDamage` makes the binding pass read "it" as `~`).
 */
const DAMAGE_TO_IT: Lowering<IrClause, Effects> = {
  head: 'dealDamageToIt',
  id: 'lower.damage-to-it',
  needs: ['effect:dealDamage', 'selector:triggerSubject'],
  lower(clause, ctx) {
    const amount = amountArg(clause, 'amount', ctx);
    if (!amount.ok) return amount;
    return eachObject(
      clause,
      ctx,
      (to) => ({ kind: 'dealDamage', amount: amount.value, to }),
      'to',
      { triggerSubject: true },
    );
  },
};

export const VELOCI_B_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  PUT_TARGET_EXILED_WITH_GRAVEYARD,
  DAMAGE_TO_IT,
];
