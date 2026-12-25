/**
 * "Nontoken creatures you control enter as a copy of enchanted creature." (Infinite Reflection; CR 614.1c, 614.12, 616.1c, 707.2): the replacement effect
 * `othersEnterAsCopyOfAttached` of an Aura on the battlefield. A permanent it matches, as it would be on the battlefield, enters as a copy of the creature the Aura
 * enchants (`zones.ts`, the same copy effect as "enter as a copy"), whatever "enter as a copy" it has itself: once it is that creature it no longer has that ability, and
 * either order of the two ends in the same copy (ruling of 2012-05-01). Read from the battlefield without what enters with it (CR 614.12).
 */
import type { ObjectFilter } from '../ast/types';
import type { CardType } from '../characteristics';
import type { ObjectId } from '../ids';
import type { GameObject, GameState } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';
import type { CopyRule } from './enters-copy';
import { matchesFilter } from './select';

/** The copy the replacement makes: the copiable values of the enchanted creature, for good (CR 707.2). */
export const COPY_OF_ATTACHED: CopyRule = { kind: 'entersAsCopy', what: {}, duration: 'permanent' };

/**
 * The creatures `entering` may enter as a copy of, one for each effect that applies to it, in the order of the Auras' timestamps, each creature once. `entering` is the
 * permanent as it would be on the battlefield; `types` replaces the card types it is read with when it enters as a copy of something else (CR 616.1).
 */
export function attachedCopySources(
  state: GameState,
  entering: GameObject,
  types?: readonly CardType[],
): ObjectId[] {
  if (entering.token !== null || entering.copyOf !== undefined) return [];
  const auras = state.battlefield
    .flatMap((id) => {
      const aura = state.objects[id];
      return aura?.attachedTo == null ? [] : [aura];
    })
    .sort((a, b) => a.timestamp - b.timestamp);
  const found: ObjectId[] = [];
  for (const aura of auras) {
    const host = aura.attachedTo == null ? undefined : state.objects[aura.attachedTo];
    if (host?.zone !== 'battlefield' || !derive(state, host).types.includes('creature')) continue;
    for (const ability of derive(state, aura).abilities) {
      if (ability.kind !== 'replacement') continue;
      if (ability.replacement.kind !== 'othersEnterAsCopyOfAttached') continue;
      const ctx = { controller: controllerOf(state, aura), source: aura.id };
      if (matches(state, entering, ability.replacement.what, ctx, types)) {
        if (!found.includes(host.id)) found.push(host.id);
      }
    }
  }
  return found;
}

function matches(
  state: GameState,
  entering: GameObject,
  what: ObjectFilter,
  ctx: Parameters<typeof matchesFilter>[3],
  types: readonly CardType[] | undefined,
): boolean {
  if (types === undefined) {
    return matchesFilter(state, entering, { ...what, zone: 'battlefield' }, ctx);
  }
  const { types: wanted, ...rest } = what;
  return (
    (wanted ?? []).every((t) => types.includes(t)) &&
    matchesFilter(state, entering, { ...rest, zone: 'battlefield' }, ctx)
  );
}
