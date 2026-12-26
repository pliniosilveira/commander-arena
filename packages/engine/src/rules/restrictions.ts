/**
 * Reading restrictions and requirements (D-094): what an object can't do or must do as the rules
 * read it. `derive` lists them (`Derived.restrictions`: static abilities and `restrict` effects);
 * this module answers the questions the rules ask where they act: may it block, can it be blocked,
 * must it attack, does it untap, can it be countered.
 */
import type { Restriction } from '../ast/types';
import type { ObjectId } from '../ids';
import type { GameObject, GameState } from '../state/types';
import { evaluateCondition } from './conditions';
import { controllerOf } from './control';
import { derive } from './derive';
import { mayHaveStatic } from './printed-statics';
import { matchesFilter } from './select';
import { staticConditionHolds } from './static-conditions';

/**
 * "Can't attack or block unless [condition]" (`restrictionUnless`, D-145): the permanent's own static ability restricts it while its
 * condition is false. Read here, where the rule acts, with the game as it is (the condition may compare power), not in a layer.
 */
function restrictedUnless(state: GameState, obj: GameObject, restriction: Restriction): boolean {
  if (restriction !== 'cantAttack' && restriction !== 'cantBlock') return false;
  if (obj.zone !== 'battlefield') return false;
  for (const a of derive(state, obj).abilities) {
    if (a.kind !== 'static' || a.static.kind !== 'restrictionUnless') continue;
    // CR 508.5: "unless defending player ...": read for each attack target (`attack-bans.ts`), not for the creature.
    if (a.static.defending === true) continue;
    if (!a.static.restrictions.includes(restriction)) continue;
    if (
      !evaluateCondition(state, a.static.unless, {
        controller: controllerOf(state, obj),
        source: obj.id,
      })
    ) {
      return true;
    }
  }
  return false;
}

/**
 * CR 509.1a: how many attackers a creature can block: one, and one more for each source of "can block an additional creature each combat" that reaches it, or any
 * number ("can block any number of creatures", `Number.POSITIVE_INFINITY`).
 */
export function blockLimitOf(state: GameState, obj: GameObject): number {
  if (hasRestriction(state, obj, 'canBlockAnyNumberOfCreatures')) return Number.POSITIVE_INFINITY;
  const extra = derive(state, obj).restrictions.filter(
    (r) => r === 'canBlockAdditionalCreature',
  ).length;
  return 1 + extra;
}

/**
 * CR 609.4, 611.2c (Wakestone Gargoyle): "Creatures you control with defender can attack this turn as though they didn't have defender": a group rule change has no fixed set of
 * objects, so the creature is matched when the rule asks, for the controller of the effect as "you". Only a battlefield permanent is matched.
 */
function groupRestriction(state: GameState, obj: GameObject, restriction: Restriction): boolean {
  if (obj.zone !== 'battlefield') return false;
  for (const e of state.continuousEffects) {
    if (e.change.kind !== 'groupRestriction' || e.change.restriction !== restriction) continue;
    if (e.change.except?.includes(obj.id) === true) continue;
    const ctx = { controller: e.change.controller, source: null };
    if (matchesFilter(state, obj, { ...e.change.filter, zone: 'battlefield' }, ctx)) return true;
  }
  return false;
}

export function hasRestriction(
  state: GameState,
  obj: GameObject,
  restriction: Restriction,
): boolean {
  return (
    derive(state, obj).restrictions.includes(restriction) ||
    restrictedUnless(state, obj, restriction) ||
    groupRestriction(state, obj, restriction)
  );
}

/**
 * CR 101.2, 701.6, 113.6g: a spell with "can't be countered" is not countered, and stays on the
 * stack. An object that is not on the stack, or that is gone, is not a spell to counter at all.
 */
export function canBeCountered(state: GameState, id: ObjectId): boolean {
  const obj = state.objects[id];
  if (obj === undefined || obj.zone !== 'stack') return false;
  return (
    !hasRestriction(state, obj, 'cantBeCountered') &&
    obj.stack?.uncounterable !== true &&
    !spellsCantBeCounteredByPermanent(state, obj) &&
    !spellsCantBeCounteredThisTurn(state, obj)
  );
}

/** CR 101.2, 611.2a: "Creature spells you cast this turn can't be countered": an effect that resolved this turn names the spell (`TurnState.uncounterableSpells`). */
function spellsCantBeCounteredThisTurn(state: GameState, spell: GameObject): boolean {
  return (state.turn.uncounterableSpells ?? []).some((e) =>
    matchesFilter(
      state,
      spell,
      { ...e.spells, zone: 'stack' },
      { controller: e.seat, source: null },
    ),
  );
}

/**
 * CR 101.2, 604.1 (D-185): "Creature spells you control can't be countered": whether a permanent on the battlefield has that ability now (and its "as
 * long as" condition holds for it) for the spell `spell`, which its filter names as the spell is on the stack, for the controller of the permanent.
 * A permanent that lost its abilities has none (`derive`).
 */
function spellsCantBeCounteredByPermanent(state: GameState, spell: GameObject): boolean {
  for (const id of state.battlefield) {
    const permanent = state.objects[id];
    if (permanent === undefined || !mayHaveStatic(state, permanent, 'spellsCantBeCountered'))
      continue;
    const ctx = { controller: controllerOf(state, permanent), source: id };
    const holds = derive(state, permanent).abilities.some(
      (a) =>
        a.kind === 'static' &&
        a.static.kind === 'spellsCantBeCountered' &&
        (a.condition === undefined || staticConditionHolds(state, a.condition, permanent)) &&
        matchesFilter(state, spell, { ...a.static.spells, zone: 'stack' }, ctx),
    );
    if (holds) return true;
  }
  return false;
}

/**
 * CR 502.3 (D-125): whether the permanent has "You may choose not to untap ~ during your untap step": the
 * derived abilities hold the static `optionalUntap` (so a permanent that lost its abilities has none).
 */
export function hasOptionalUntap(state: GameState, obj: GameObject): boolean {
  return derive(state, obj).abilities.some(
    (a) => a.kind === 'static' && a.static.kind === 'optionalUntap',
  );
}
