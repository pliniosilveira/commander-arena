/**
 * How many times a spell or a permanent was kicked (CR 702.33c, 702.33d, D-110): the count the caster chose
 * for Multikicker, 1 for Kicker paid once, 0 for none. Read from the object, which is the spell on the
 * stack or the permanent that remembers it, or its last-known information once it has left (CR 113.7a).
 */
import type { Ability } from '../ast/types';
import type { ManaSymbol } from '../mana/types';
import { definitionOf, printedCard } from '../state/ops';
import type { GameObject, GameState } from '../state/types';

/** How many times the squad cost of the spell, or of the spell the permanent came from, was paid (CR 702.157a): 0 for an object whose squad cost was not paid. */
export function squadsPaidOf(obj: GameObject | null): number {
  if (obj === null) return 0;
  return obj.stack?.replicated ?? obj.squads ?? 0;
}

export function timesKickedOf(obj: GameObject | null): number {
  if (obj === null) return 0;
  const counted = obj.stack?.kicks ?? obj.kicks;
  if (counted !== undefined) return counted;
  return obj.stack?.kicked === true || obj.kicked === true ? 1 : 0;
}

/**
 * "If it was kicked with its [A] kicker" (CR 702.33f): the kicker cost of the object's "Kicker [A] and/or [B]" whose mana is `symbols` is one of the kicker costs it was kicked
 * with (`StackData.kickers` of the spell, or what the permanent it became remembers). The face is the object's (a copy of a spell has the face it copies), or the abilities of
 * a token a copy of a permanent spell became (CR 707.10f).
 */
export function kickedWith(
  state: GameState,
  obj: GameObject,
  symbols: readonly ManaSymbol[],
): boolean {
  // The face as `faceOf` reads it (a copy of a spell has the face it copies); not imported from `legality.ts`, which imports this module.
  const card = printedCard(obj);
  const face = card === null ? undefined : definitionOf(state, card).faces[obj.face];
  const abilities: readonly Ability[] = face?.abilities ?? obj.token?.abilities ?? [];
  let costs: readonly (readonly { readonly kind: string }[])[] = [];
  for (const a of abilities) {
    if (a.kind === 'keyword' && a.keyword.kind === 'kickerAndOr') costs = a.keyword.costs;
  }
  const index = costs.findIndex((cost) => {
    const [only] = cost;
    return (
      cost.length === 1 &&
      only !== undefined &&
      'symbols' in only &&
      Array.isArray(only.symbols) &&
      only.symbols.length === symbols.length &&
      only.symbols.every((s, i) => s === symbols[i])
    );
  });
  const paid = obj.stack?.kickers ?? obj.kickers ?? [];
  return index >= 0 && paid.includes(index);
}
