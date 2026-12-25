/**
 * Evoke that a static ability of a permanent gives to the spells its controller casts from the hand (`grantAlternativeCostToSpells`, CR 702.74a, 118.9, 613.1f, 601.2b): "Elemental
 * permanent spells you cast from your hand gain evoke {4} as you cast them." The grant is read as the spell is cast (the card is in the hand, `castAs` is the spell it would be) and
 * kept on the spell (`StackData.evokeGrant`), so that the permanent it becomes still has the evoke sacrifice trigger after the permanent that gave the cost has left the battlefield
 * (`rules/derive-alt.ts`). A spell cast for it is cast as one with a printed evoke cost is (`CastAlternative` `evoke`).
 */

import type { Cost } from '../ast/types';
import { isPermanentType } from '../characteristics';
import type { ObjectId, SeatId } from '../ids';
import { definitionOf } from '../state/ops';
import type { GameObject, GameState } from '../state/types';
import { alternativeOf, manaCostAsFlashbackCost } from './alt-costs';
import { controllerOf } from './control';
import { derive } from './derive';
import { altCostGrantSources } from './derive-statics';
import { printedFaceOf } from './layouts';
import { matchesFilter } from './select';
import { staticConditionHolds } from './static-conditions';

/** An evoke cost a static ability gives a spell: a mana cost. */
export interface GrantedEvoke {
  readonly kind: 'evoke';
  readonly cost: readonly Cost[];
}

/**
 * The evoke cost a static ability gives `spell` (the stack object, or the card as the spell it would be, `castAs`) when `seat` casts it from `zone`, or null. A spell on the stack has the
 * one it was cast with (`StackData.evokeGrant`) and nothing else: a copy is not cast (CR 707.10) and a spell cast another way was not given one. The first permanent, in battlefield
 * order, that gives one decides (the cost of each is given as the spell is cast: there is no choice between them to make here).
 */
export function grantedEvokeOf(
  state: GameState,
  seat: SeatId,
  spell: GameObject,
  zone: GameObject['zone'] | undefined,
): GrantedEvoke | null {
  if (spell.stack !== null) {
    const kept = spell.stack.evokeGrant;
    return kept === undefined ? null : { kind: 'evoke', cost: kept.cost };
  }
  if (zone !== 'hand' || spell.copyOf !== undefined) return null;
  const sources = altCostGrantSources(state);
  if (sources.length === 0) return null;
  // An evoke cost is for a permanent spell (CR 702.74a: the permanent is sacrificed when it enters).
  if (!derive(state, spell).types.some(isPermanentType)) return null;
  for (const source of sources) {
    if (source.alt.kind !== 'evoke') continue;
    if (controllerOf(state, source.object) !== seat) continue;
    if (
      source.condition !== undefined &&
      !staticConditionHolds(state, source.condition, source.object)
    ) {
      continue;
    }
    if (
      matchesFilter(
        state,
        spell,
        { ...source.what, zone: 'stack' },
        { controller: seat, source: source.object.id },
      )
    ) {
      return { kind: 'evoke', cost: source.alt.cost };
    }
  }
  return null;
}

/** An energy alternative cost a static ability gives a spell: the counters, and the permanent that gives it when it is only for one spell each turn. */
export interface GrantedEnergy {
  readonly count: number;
  /** Set when the grant is "once each turn": the permanent whose use this turn is recorded as the spell is cast. */
  readonly once?: ObjectId;
}

/**
 * The energy a static ability of a permanent lets `seat` pay rather than the mana cost of `spell` (`grantEnergyAlternative`, issue 105, CR 118.9, 107.14), or null. For a permanent
 * spell cast from the zone the grant names ("from exile", Tlincalli Hunter; "from your hand", Darksteel Monolith; any zone it is cast from when none is named); the permanent that gives the least decides when several do, and a grant "once each
 * turn" gives nothing once its permanent has been used this turn (CR 601.2b). The caster must also have the counters (`canPaySpellCost`).
 */
export function energyGrantFor(
  state: GameState,
  seat: SeatId,
  spell: GameObject,
  zone: GameObject['zone'] | undefined,
): GrantedEnergy | null {
  if (spell.stack !== null) {
    return spell.stack.energyGrant === undefined
      ? null
      : {
          count: spell.stack.energyGrant,
          ...(spell.stack.energyGrantOnce === undefined
            ? {}
            : { once: spell.stack.energyGrantOnce }),
        };
  }
  if (zone === undefined || spell.copyOf !== undefined) return null;
  const sources = altCostGrantSources(state);
  if (sources.length === 0) return null;
  const isPermanentSpell = derive(state, spell).types.some(isPermanentType);
  let least: GrantedEnergy | null = null;
  for (const source of sources) {
    if (source.alt.kind !== 'energy') continue;
    // A grant is for permanent spells unless it says it is for spells of any kind (`anySpell`, Darksteel Monolith's colorless spells).
    if (source.alt.anySpell !== true && !isPermanentSpell) continue;
    // A grant that names no zone is for the spell wherever it is cast from (CR 601.2a, 118.9): "spells you cast".
    if (source.alt.from !== undefined && source.alt.from !== zone) continue;
    if (controllerOf(state, source.object) !== seat) continue;
    if (
      source.alt.oncePerTurn === true &&
      (state.turnLog.oncePerTurnGrants ?? []).includes(source.object.id)
    ) {
      continue;
    }
    if (
      source.condition !== undefined &&
      !staticConditionHolds(state, source.condition, source.object)
    ) {
      continue;
    }
    if (
      matchesFilter(
        state,
        spell,
        { ...source.what, zone: 'stack' },
        { controller: seat, source: source.object.id },
      )
    ) {
      if (least === null || source.alt.count < least.count) {
        least = {
          count: source.alt.count,
          ...(source.alt.oncePerTurn === true ? { once: source.object.id } : {}),
        };
      }
    }
  }
  return least;
}

/** The energy count of `energyGrantFor`, or null. */
export function grantedEnergyOf(
  state: GameState,
  seat: SeatId,
  spell: GameObject,
  zone: GameObject['zone'] | undefined,
): number | null {
  return energyGrantFor(state, seat, spell, zone)?.count ?? null;
}

/**
 * The mana a static ability of a permanent lets `seat` pay rather than the mana cost of `spell` (`grantManaAlternative`, Fist of Suns, CR 118.9), or null. A spell on the stack has the one it
 * was cast with (`StackData.manaGrant`); a copy is not cast (CR 707.10). Permanents give the same kind of cost: the first one, in battlefield order, decides.
 */
export function grantedManaOf(
  state: GameState,
  seat: SeatId,
  spell: GameObject,
  zone: GameObject['zone'] | undefined,
): readonly string[] | null {
  if (spell.stack !== null) return spell.stack.manaGrant ?? null;
  if (zone === undefined || spell.copyOf !== undefined) return null;
  for (const source of altCostGrantSources(state)) {
    if (source.alt.kind !== 'mana') continue;
    if (controllerOf(state, source.object) !== seat) continue;
    if (
      source.condition !== undefined &&
      !staticConditionHolds(state, source.condition, source.object)
    ) {
      continue;
    }
    if (
      matchesFilter(
        state,
        spell,
        { ...source.what, zone: 'stack' },
        { controller: seat, source: source.object.id },
      )
    ) {
      return source.alt.symbols;
    }
  }
  return null;
}

/** The `StackData.evokeGrant` of a card cast for an evoke cost a static ability gave its spell: nothing for a card with a printed evoke cost. */
export function evokeGrantData(
  state: GameState,
  seat: SeatId,
  spell: GameObject,
  zone: GameObject['zone'] | undefined,
): { readonly evokeGrant: { readonly cost: readonly Cost[] } } | Record<never, never> {
  if (spell.card === null) return {};
  const face = printedFaceOf(definitionOf(state, spell.card), spell);
  if (alternativeOf(face, 'evoke') !== null) return {};
  const granted = grantedEvokeOf(state, seat, spell, zone);
  return granted === null ? {} : { evokeGrant: { cost: granted.cost } };
}

/**
 * The blitz cost a static ability gives `spell` (`grantAlternativeCostToSpells` `blitz`, "Each creature spell you cast with mana value 4 or greater has blitz. The blitz cost is equal to its
 * mana cost.", CR 702.152a, 118.9, 613.1f) when `seat` casts it from `zone` (the hand or the command zone), or null. The cost is the spell's mana cost; a spell with none gets nothing (a cost
 * equal to nothing cannot be paid, CR 202.1b), nor does a card that lists a blitz cost of its own (it is cast for that one) or a copy (CR 707.10). A spell on the stack has the grant it was cast
 * with (`StackData.blitzGrant`) and nothing else.
 */
export function grantedBlitzOf(
  state: GameState,
  seat: SeatId,
  spell: GameObject,
  zone: GameObject['zone'] | undefined,
): { readonly kind: 'blitz'; readonly cost: readonly Cost[] } | null {
  if (spell.card === null) return null;
  const face = printedFaceOf(definitionOf(state, spell.card), spell);
  const cost = manaCostAsFlashbackCost(face);
  if (cost === null || alternativeOf(face, 'blitz') !== null) return null;
  if (spell.stack !== null) {
    return spell.stack.blitzGrant === true ? { kind: 'blitz', cost } : null;
  }
  if ((zone !== 'hand' && zone !== 'command') || spell.copyOf !== undefined) return null;
  const sources = altCostGrantSources(state);
  if (sources.length === 0) return null;
  for (const source of sources) {
    if (source.alt.kind !== 'blitz') continue;
    if (controllerOf(state, source.object) !== seat) continue;
    if (
      source.condition !== undefined &&
      !staticConditionHolds(state, source.condition, source.object)
    ) {
      continue;
    }
    if (
      matchesFilter(
        state,
        spell,
        { ...source.what, zone: 'stack' },
        { controller: seat, source: source.object.id },
      )
    ) {
      return { kind: 'blitz', cost };
    }
  }
  return null;
}

/** The `StackData.blitzGrant` of a card cast for a blitz cost a static ability gave its spell: nothing for a card with a printed blitz cost. */
export function blitzGrantData(
  state: GameState,
  seat: SeatId,
  spell: GameObject,
  zone: GameObject['zone'] | undefined,
): { readonly blitzGrant: true } | Record<never, never> {
  return grantedBlitzOf(state, seat, spell, zone) === null ? {} : { blitzGrant: true as const };
}
