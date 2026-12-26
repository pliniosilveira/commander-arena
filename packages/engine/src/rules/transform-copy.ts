/**
 * "As this creature transforms into Olag, Ludevic's Hubris, it becomes a copy of a creature card exiled with it, except ... Put a number of +1/+1 counters on Olag equal to the number of
 * creature cards exiled with it." (Ludevic, Necrogenius; CR 701.27, 712.18, 707.2, 707.9, 613.2a, 607.2a; unchecked: the CR text was not at hand): the `asTransforms` replacement of the face
 * a permanent turns up. As the permanent transforms it becomes, for good, a copy of one of the cards it exiled with its linked ability that are still in exile (a layer 1 effect, so the
 * face it has now is the one under it, and a later copy effect goes on top by timestamp, CR 613.7). It is the same object afterwards, so the link it has is the one the front face made.
 */
import type { Replacement } from '../ast/types';
import type { CardType } from '../characteristics';
import type { ObjectId, SeatId } from '../ids';
import type { GameEvent } from '../state/events';
import { definitionOf } from '../state/ops';
import type { GameState, Instruction } from '../state/types';
import { copyEffect } from './continuous';
import { controllerOf } from './control';
import { counterBonuses } from './counter-bonus';
import { counterBlockers } from './counter-prevention';
import { putCountersOn } from './counter-put';
import { derive } from './derive';
import { createEmblem } from './emblem';

type AsTransforms = Extract<Replacement, { kind: 'asTransforms' }>;

/** The `asTransforms` replacements of the face `face` of the card behind `object`. */
function asTransformsOf(state: GameState, object: ObjectId, face: number): readonly AsTransforms[] {
  const obj = state.objects[object];
  if (obj === undefined || obj.card === null) return [];
  const abilities = definitionOf(state, obj.card).faces[face]?.abilities ?? [];
  const found: AsTransforms[] = [];
  for (const a of abilities) {
    if (a.kind === 'replacement' && a.replacement.kind === 'asTransforms') {
      found.push(a.replacement);
    }
  }
  return found;
}

/** The cards `object` exiled with its linked ability that are still in exile and have one of `types` as they are now (CR 607.2a, 400.7). */
function linkedExileCards(
  state: GameState,
  object: ObjectId,
  types: readonly CardType[],
): ObjectId[] {
  const out: ObjectId[] = [];
  for (const id of state.objects[object]?.linkedExile ?? []) {
    const card = state.objects[id];
    if (card === undefined || card.zone !== 'exile') continue;
    if (!derive(state, card).types.some((t) => types.includes(t))) continue;
    out.push(id);
  }
  return out;
}

/**
 * The instruction that makes the transformed permanent the copy, for each `asTransforms` the face it turned up has; nothing when no card it exiled with it fits (and then no
 * counters either: they count those cards).
 */
export function transformCopyInstructions(
  state: GameState,
  object: ObjectId,
  face: number,
): Instruction[] {
  const out: Instruction[] = [];
  for (const replacement of asTransformsOf(state, object, face)) {
    const cards = linkedExileCards(state, object, replacement.cardTypes);
    if (cards.length === 0) continue;
    out.push({
      kind: 'copyFromCards',
      cards,
      objects: [object],
      chosen: null,
      transform: replacement,
    });
  }
  return out;
}

/**
 * The emblems the face `face` of a permanent gives its controller as it turns up (`asTransformsEmblem`, CR 701.27, 114.1, 114.2).
 */
export function transformEmblems(
  state: GameState,
  object: ObjectId,
  face: number,
): { state: GameState; events: readonly GameEvent[] } {
  const obj = state.objects[object];
  if (obj === undefined || obj.card === null) return { state, events: [] };
  const def = definitionOf(state, obj.card);
  let next = state;
  const events: GameEvent[] = [];
  for (const a of def.faces[face]?.abilities ?? []) {
    if (a.kind !== 'replacement' || a.replacement.kind !== 'asTransformsEmblem') continue;
    const made = createEmblem(
      next,
      controllerOf(next, obj),
      a.replacement.abilities,
      a.replacement.text,
      def.faces[face]?.name,
    );
    next = made.state;
    events.push(...made.events);
  }
  return { state: next, events };
}

/** Puts the copy effect of the chosen card on the permanent, then the counters the replacement names. */
export function applyTransformCopy(
  state: GameState,
  seat: SeatId,
  chosen: ObjectId,
  object: ObjectId,
  replacement: AsTransforms,
): { state: GameState; events: readonly GameEvent[] } {
  const source = state.objects[chosen];
  if (source === undefined || state.objects[object]?.zone !== 'battlefield') {
    return { state, events: [] };
  }
  // CR 707.9a (unchecked): "except its name is ~" is the name the new face gives, which the object has now.
  const copied = copyEffect(
    state,
    { duration: 'permanent', keepName: true, ...replacement.copy },
    source,
    [object],
  );
  let next = copied.state;
  const events: GameEvent[] = [...copied.events];
  if (replacement.counters !== undefined) {
    const count = linkedExileCards(next, object, replacement.counters.perLinkedExile).length;
    if (count > 0) {
      const put = putCountersOn(
        next,
        next,
        object,
        replacement.counters.counter,
        count,
        seat,
        counterBlockers(next),
        counterBonuses(next),
      );
      next = put.state;
      events.push(...put.events);
    }
  }
  return { state: next, events };
}
