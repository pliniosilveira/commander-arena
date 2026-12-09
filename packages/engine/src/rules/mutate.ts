/**
 * Mutate (CR 702.140) and merging with permanents (CR 730): the target slot of a mutating creature spell and what happens as it resolves.
 *
 * A creature spell cast for its mutate cost is a mutating creature spell (CR 702.140a) with a target of its own: a non-Human creature with the same owner as the spell. As it begins to
 * resolve, if that target is illegal it is not countered but resolves as a creature spell (CR 702.140b, `rules/stack.ts`); if it is legal the spell does not enter the battlefield but
 * merges with the target (CR 702.140c), over or under as its controller chooses (`mergeOnto`).
 *
 * A merged permanent is the same object it was before (CR 730.2b, 730.2c): it keeps its id, timestamp, counters, damage, tapped status, attachments and controller, and is not considered
 * to have entered the battlefield. It is `GameObject.merged`: every card or token that represents it, top to bottom; `card`, `token` and `face` mirror the top one (CR 730.2a, 730.2d). The
 * characteristics and abilities are derived from the components (`rules/copiable.ts`), never stored. When it leaves the battlefield `rules/zones.ts` makes one permanent leave and each
 * component an object of its own (CR 730.3).
 */
import type { ObjectId } from '../ids';
import type { ChooseOptionDecision } from '../state/decisions';
import type { GameEvent } from '../state/events';
import { allocateTimestamp, definitionOf, patchObject, removeFromZone } from '../state/ops';
import type { GameObject, GameState, MergedComponent } from '../state/types';
import { valuesToCopy } from './copiable';
import { isFaceDown } from './face-down';
import { isCommanderCardId } from './melded';
import { recordLastKnown } from './zones';

/**
 * Why a legal target can not be merged with after all (the spell then resolves as a creature spell, CR 702.140b), or null when it can. Three cases are not built (`docs/ROADMAP.md`):
 * a face-down permanent (CR 730.2e-g), a melded permanent, and a merge that would hold two commander cards of one game (CR 903.3c names one commander component).
 */
export function mergeRefusal(
  state: GameState,
  spell: GameObject,
  target: GameObject,
): string | null {
  if (target.zone !== 'battlefield') return 'the target is not on the battlefield';
  if (isFaceDown(target)) return 'a face-down permanent can not be merged with';
  if (target.meldedWith !== undefined) return 'a melded permanent can not be merged with';
  if (target.owner !== spell.owner) return 'the target has another owner than the spell';
  const spellCommander = spell.card !== null && isCommanderCardId(state, spell.card);
  const targetCommanders = (target.merged ?? [{ card: target.card }]).filter((part) =>
    isCommanderCardId(state, part.card),
  );
  if (spellCommander && targetCommanders.length > 0) {
    return 'a merged permanent with two commander cards is not supported';
  }
  return null;
}

/** CR 702.140c: the question of the controller of a resolving mutating creature spell whose target is legal: on top of the creature or under it. */
export function mutatePositionDecision(
  state: GameState,
  spell: GameObject,
): Omit<ChooseOptionDecision, 'id'> {
  const name = spell.card === null ? '' : definitionOf(state, spell.card).name;
  return {
    kind: 'chooseOption',
    seat: spell.controller,
    purpose: 'mutatePosition',
    options: ['over', 'under'],
    source: spell.id,
    sourceName: name,
    sourceOracleText: '',
  };
}

/** The component a spell on the stack becomes in the merged permanent: its card, or, for a copy of a spell, a token with the copiable values of the spell (CR 707.10f, 730.2d). */
function componentOf(
  state: GameState,
  spell: GameObject,
  mergedAt: number,
  over: boolean,
): MergedComponent {
  const base = {
    face: spell.face,
    ...(over ? { over: true as const } : {}),
    mergedAt,
  };
  if (spell.card !== null) return { card: spell.card, token: null, ...base };
  return {
    card: null,
    token: { ...valuesToCopy(state, spell), copy: true as const },
    ...base,
    face: 0,
  };
}

/**
 * CR 702.140c, 730.2: merges the mutating creature spell with the permanent it targets, on top of it (`over`) or under it. The spell leaves the stack and ceases to exist as an object
 * of its own (its last-known information names the permanent as its successor, so "that creature spell" finds the merged permanent, CR 702.140f); the permanent keeps its id and all
 * else, and gets the new component and a timestamp for the merge, which is a copiable effect (CR 730.2a). Nothing entered the battlefield (CR 730.2b), so the event is a component's:
 * the cards that trigger on entering do not see it. The event `mutated` is what "whenever this creature mutates" triggers on (CR 702.140d). The caller has checked `mergeRefusal`.
 */
export function mergeOnto(
  state: GameState,
  spellId: ObjectId,
  targetId: ObjectId,
  over: boolean,
): { readonly state: GameState; readonly events: readonly GameEvent[] } {
  const spell = state.objects[spellId];
  const target = state.objects[targetId];
  if (spell === undefined || target === undefined) return { state, events: [] };
  let next = recordLastKnown(state, spell);
  const known = next.lki[spellId];
  if (known !== undefined) {
    next = { ...next, lki: { ...next.lki, [spellId]: { ...known, successor: targetId } } };
  }
  next = removeFromZone(next, spell);
  {
    const { [spellId]: _gone, ...rest } = next.objects;
    next = { ...next, objects: rest };
  }
  const [stamp, stamped] = allocateTimestamp(next);
  next = stamped;
  const part = componentOf(next, spell, stamp, over);
  const before: readonly MergedComponent[] = target.merged ?? [
    { card: target.card, token: target.token, face: target.face },
  ];
  const parts = over ? [part, ...before] : [...before, part];
  // CR 730.2a, 730.2d: the top component is what the object's card, token and face name; it is a token only if the top component is one.
  next = patchObject(next, targetId, {
    merged: parts,
    ...(over ? { card: part.card, token: part.token, face: part.face } : {}),
  });
  const events: GameEvent[] = [
    {
      kind: 'zoneChanged',
      card: spell.card,
      from: spellId,
      to: targetId,
      fromZone: 'stack',
      toZone: 'battlefield',
      component: true,
    },
    { kind: 'mutated', object: targetId, spell: spellId, card: spell.card, over },
  ];
  return { state: next, events };
}
