/**
 * Flashback that an effect or a permanent gives to the cards of a graveyard, with the cost equal to the card's mana cost (CR 702.34a, 118.9): "Each instant and sorcery card in
 * your graveyard has flashback. The flashback cost is equal to that card's mana cost." (the static ability `grantFlashbackToGraveyardCards`) and "Each instant and sorcery card
 * in your graveyard gains flashback until end of turn. The flashback cost is equal to its mana cost." (the effect `gainFlashbackFromManaCost`, which leaves a continuous effect
 * that names the cards, CR 611.2c). A card cast for it is cast as a printed flashback is (`CastAlternative` `flashback`): from its owner's graveyard, exiled when it leaves the stack.
 */
import type { Cost, Effect } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import { allocateTimestamp, getSeat } from '../state/ops';
import type {
  ChosenTarget,
  ContinuousEffect,
  GameObject,
  GameState,
  ResolutionContext,
} from '../state/types';
import { controllerOf } from './control';
import { flashbackGrantSources } from './derive-statics';
import { matchesFilter, resolveObjects, type SelectContext } from './select';
import { staticConditionHolds } from './static-conditions';
import { done, type StepOutcome } from './step-outcome';

/**
 * "Each instant and sorcery card in your graveyard gains flashback until end of turn" (CR 611.2a, 611.2c): one continuous effect that names the cards of the controller's
 * graveyard the filter describes as the effect resolves, until the end of the turn. It does nothing when there are none.
 */
export function runGainFlashbackFromManaCost(
  state: GameState,
  res: ResolutionContext,
  effect: Extract<Effect, { kind: 'gainFlashbackFromManaCost' }>,
): StepOutcome {
  const cards = getSeat(state, res.controller).graveyard.filter((id) => {
    const card = state.objects[id];
    return (
      card !== undefined &&
      matchesFilter(
        state,
        card,
        { ...effect.what, zone: 'graveyard' },
        { controller: res.controller, source: res.source },
      )
    );
  });
  if (cards.length === 0) return done(state);
  const [timestamp, stamped] = allocateTimestamp(state);
  const created: ContinuousEffect = {
    id: `ce${timestamp}`,
    timestamp,
    objects: cards,
    until: 'endOfTurn',
    change: { kind: 'flashbackFromManaCost' },
  };
  return done({ ...stamped, continuousEffects: [...stamped.continuousEffects, created] });
}

/**
 * "Each artifact creature card in your graveyard gains unearth {3} until end of turn" (Ghost Ark, CR 702.84a, 611.2a, 611.2c): one continuous effect that names the cards of the controller's
 * graveyard the filter describes as the effect resolves, until the end of the turn. It does nothing when there are none.
 */
export function runGainUnearth(
  state: GameState,
  res: ResolutionContext,
  effect: Extract<Effect, { kind: 'gainUnearth' }>,
): StepOutcome {
  const cards = getSeat(state, res.controller).graveyard.filter((id) => {
    const card = state.objects[id];
    return (
      card !== undefined &&
      matchesFilter(
        state,
        card,
        { ...effect.what, zone: 'graveyard' },
        { controller: res.controller, source: res.source },
      )
    );
  });
  if (cards.length === 0) return done(state);
  const [timestamp, stamped] = allocateTimestamp(state);
  const created: ContinuousEffect = {
    id: `ce${timestamp}`,
    timestamp,
    objects: cards,
    until: 'endOfTurn',
    change: { kind: 'grantUnearth', cost: effect.cost },
  };
  return done({ ...stamped, continuousEffects: [...stamped.continuousEffects, created] });
}

/**
 * "Target instant or sorcery card in your graveyard gains flashback until end of turn. The flashback cost is equal to its mana cost." (CR 702.34a, 611.2a, 611.2c): one continuous
 * effect that names each card the selector names that is in the graveyard of the controller (its owner) as the effect resolves. A target that left the graveyard is a new object and
 * gets nothing (CR 400.7, 608.2b).
 */
export function runGainFlashbackToTarget(
  state: GameState,
  res: ResolutionContext,
  effect: Extract<Effect, { kind: 'gainFlashbackToTarget' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  const cards = resolveObjects(state, effect.objects, ctx, targets).filter((id) => {
    const card = state.objects[id];
    return card?.zone === 'graveyard' && card.owner === res.controller;
  });
  if (cards.length === 0) return done(state);
  const [timestamp, stamped] = allocateTimestamp(state);
  const created: ContinuousEffect = {
    id: `ce${timestamp}`,
    timestamp,
    objects: cards,
    until: 'endOfTurn',
    change: {
      kind: 'flashbackFromManaCost',
      ...(effect.cost === undefined ? {} : { cost: effect.cost }),
    },
  };
  return done({ ...stamped, continuousEffects: [...stamped.continuousEffects, created] });
}

/**
 * The flashback cost an effect named for the card (in the graveyard) or the spell it was cast as (`StackData.flashbackGrant`), or null when none did: a printed flashback cost is
 * not looked at here, and a card the effect gave no cost to has its mana cost.
 */
export function namedFlashbackCost(state: GameState, obj: GameObject): readonly Cost[] | null {
  if (obj.stack?.flashbackGrant !== undefined) return obj.stack.flashbackGrant;
  if (obj.zone !== 'graveyard') return null;
  for (const e of state.continuousEffects) {
    if (
      e.change.kind === 'flashbackFromManaCost' &&
      e.change.cost !== undefined &&
      named(e.objects, obj.id)
    ) {
      return e.change.cost;
    }
  }
  return null;
}

/** The `StackData.flashbackGrant` of a card cast for a flashback cost an effect named: nothing for a card with no such grant. */
export function flashbackGrantData(
  state: GameState,
  obj: GameObject,
): Record<string, never> | { readonly flashbackGrant: readonly Cost[] } {
  const granted = namedFlashbackCost(state, obj);
  return granted === null ? {} : { flashbackGrant: granted };
}

/**
 * Whether `obj`, a card in the graveyard of `seat` (its owner), has flashback with the cost equal to its mana cost because an effect named it this turn or a permanent `seat`
 * controls gives it (CR 702.34a, 613.1f). The card still needs a mana cost and to be an instant or a sorcery, which `castZone` checks.
 */
export function hasGrantedFlashback(state: GameState, seat: SeatId, obj: GameObject): boolean {
  if (obj.zone !== 'graveyard' || obj.owner !== seat) return false;
  if (
    state.continuousEffects.some(
      (e) => e.change.kind === 'flashbackFromManaCost' && named(e.objects, obj.id),
    )
  ) {
    return true;
  }
  for (const source of flashbackGrantSources(state)) {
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
        obj,
        { ...source.what, zone: 'graveyard' },
        { controller: seat, source: source.object.id },
      )
    ) {
      return true;
    }
  }
  return false;
}

function named(objects: readonly ObjectId[], id: ObjectId): boolean {
  return objects.includes(id);
}
