/**
 * The "as long as" of a static ability (D-133, CR 611.3a): whether a condition holds for the permanent that has the ability,
 * read while `derive` is working out the characteristics of some permanent. So it reads only what no effect of layer 7
 * changes (CR 613.8): counts through `typeViewOf` (types, subtypes, colors, controller, tapped status and zone after layers
 * 1, 4 and 5, as the static amounts of D-115 do), the controller's life total, commanders, designations and the source's own
 * type line and tapped status. Nothing here may import `derive`: it depends on this file.
 *
 * `validateCard` allows a static ability only the conditions this file reads (`ast/validate-static-condition.ts`); any other
 * kind never holds here.
 */
import type { Condition, PlayerSelector } from '../ast/types';
import type { SeatId } from '../ids';
import { getSeat, objectsInZone, opponentsOf, seatsInOrder } from '../state/ops';
import type { GameObject, GameState } from '../state/types';
import {
  attachedControlledByAnother,
  attachedIsAttacking,
  attackingAloneHolds,
  blockingOrBlockedByHolds,
} from './blocked-by';
import {
  cardsInGraveyardHolds,
  cardsInLibraryHolds,
  controlsCommander,
  enteredThisTurnHolds,
  lifeBelowHalfStartingHolds,
  lifeGainedThisTurnHolds,
  lifeTotalHolds,
  playerDealtDamageHolds,
  spellsCastThisTurnHolds,
  youLostLifeThisTurnHolds,
} from './condition-reads';
import { controllerOf } from './control';
import { countersOfKind } from './counters-of-kind';
import { cardTypesAmongForSource, countForSource, partySizeForSource } from './derive-count';
import { typeViewOf } from './derive-view';
import { designationHolders, hasMaxSpeed, monarchAsTurnBegan } from './designations';
import { devotionOf } from './devotion';
import { matchesFilterWith } from './filter-match';
import { opponentHandSizeHolds } from './hand-size';
import { modifiedBeforeLayers } from './modified-before-layers';
import { partnerOf } from './pairing';

/** The players a static ability's condition names (`validateCard`: you, each player, each opponent, this permanent's controller or owner). */
function playersOf(state: GameState, selector: PlayerSelector, source: GameObject): SeatId[] {
  switch (selector.kind) {
    case 'you':
      return [controllerOf(state, source)];
    case 'eachPlayer':
      return seatsInOrder(state, controllerOf(state, source));
    case 'eachOpponent':
      return opponentsOf(state, controllerOf(state, source));
    case 'all':
      return selector.of.flatMap((member) => playersOf(state, member, source));
    case 'controllerOf':
    case 'ownerOf': {
      // D-139: the controller or owner of this permanent, or of the permanent it is attached to ("unless that player is the monarch").
      const host =
        selector.of.kind === 'attached'
          ? source.attachedTo === null
            ? undefined
            : state.objects[source.attachedTo]
          : source;
      if (host === undefined) return [];
      return [selector.kind === 'controllerOf' ? controllerOf(state, host) : host.owner];
    }
    case 'defendingPlayer': {
      // CR 508.5: the player the permanent is attacking (the controller of the planeswalker or the protector of the battle it attacks), or the one it attacked before it left combat. Read from the
      // combat record, not through `defendingPlayerOf`, which reads `derive`.
      const entry = state.combat?.attackers.find((a) => a.object === source.id);
      if (entry === undefined) return [];
      const seat = entry.target.kind === 'player' ? entry.target.seat : entry.defender;
      return seat === undefined || state.seats[seat]?.hasLost === true ? [] : [seat];
    }
    default:
      return [];
  }
}

/**
 * CR 508.5, 509.1b (Hooded Horror): no player in the game controls more creatures than the player `source` is attacking. Creatures are counted by their types (layers 1, 4 and 5) and
 * controllers (layer 2), so no layer 7 effect changes the answer (CR 613.8).
 */
export function defendingPlayerHasMostCreatures(state: GameState, source: GameObject): boolean {
  const [defending] = playersOf(state, { kind: 'defendingPlayer' }, source);
  if (defending === undefined) return false;
  const counts = new Map<SeatId, number>();
  for (const id of objectsInZone(state, 'battlefield')) {
    const obj = state.objects[id];
    if (obj === undefined || !typeViewOf(state, obj).types.includes('creature')) continue;
    const seat = controllerOf(state, obj);
    counts.set(seat, (counts.get(seat) ?? 0) + 1);
  }
  const mine = counts.get(defending) ?? 0;
  return [...counts.values()].every((n) => n <= mine);
}

/**
 * CR 508.5, 509.1b ("As long as defending player controls an artifact"): the player `source` attacks controls at least `count` battlefield permanents that match `filter`; false while it
 * attacks nobody.
 */
export function defendingPlayerControlsAtLeastHolds(
  state: GameState,
  condition: Extract<Condition, { kind: 'defendingPlayerControlsAtLeast' }>,
  source: GameObject,
): boolean {
  const [defending] = playersOf(state, { kind: 'defendingPlayer' }, source);
  if (defending === undefined) return false;
  return (
    countForSource(
      state,
      { ...condition.filter, zone: 'battlefield', controller: 'defendingPlayer' },
      source,
    ) >= condition.count
  );
}

/** Whether `condition` holds for `source`, the permanent whose static ability it conditions. */
export function staticConditionHolds(
  state: GameState,
  condition: Condition,
  source: GameObject,
): boolean {
  switch (condition.kind) {
    case 'controlsAtLeast':
      // "You control": the source's controller's permanents on the battlefield, `other` leaving out the source.
      return (
        countForSource(
          state,
          { ...condition.filter, zone: 'battlefield', controller: 'you' },
          source,
        ) >= condition.count
      );
    case 'opponentControlsAtLeast':
      // CR 109.4, 613.8 (Black Scarab): some opponent controls a permanent that matches (`validateCard` allows a count of one), read through layers 1, 4 and 5 like a count of "you control".
      return (
        condition.count === 1 &&
        countForSource(
          state,
          { ...condition.filter, zone: 'battlefield', controller: 'opponent' },
          source,
        ) >= 1
      );
    case 'yourTurn': // D-206 (CR 611.3a): the active player is the controller of the permanent, which no layer changes
      return state.turn.activeSeat === controllerOf(state, source);
    case 'controlCommander':
      return controlsCommander(state, controllerOf(state, source), condition);
    case 'lifeTotal':
      return lifeTotalHolds(state, controllerOf(state, source), condition);
    case 'lifeBelowHalfStarting': // CR 119.1: the seats' life totals, which no layer changes
      return lifeBelowHalfStartingHolds(state, controllerOf(state, source), condition);
    case 'opponentPoisonAtLeast':
      return state.seats.some(
        (seat) =>
          seat.id !== controllerOf(state, source) &&
          !seat.hasLost &&
          seat.poison >= condition.count,
      );
    case 'opponentCardsInHand': // CR 402.1, 613.8: the number of cards in the opponents' hands, which no layer changes
      return opponentHandSizeHolds(state, controllerOf(state, source), condition.compare);
    case 'chosenOption': // D-151: what the permanent chose as it entered, which no layer changes
      return source.chosen?.option === condition.option;
    case 'enteredThisTurn': // D-151: the turn log, which no layer changes
      return enteredThisTurnHolds(state, controllerOf(state, source), condition, source.id);
    case 'thisHarnessed': // CR 701.64b: the designation of the permanent, which no layer changes
      return source.zone === 'battlefield' && source.harnessed === true;
    case 'thisMonstrous': // CR 701.37b: the designation of the permanent, which no layer changes
      return source.zone === 'battlefield' && source.monstrous === true;
    case 'thisSaddled': // CR 702.171b: the designation of the permanent, which no layer changes
      return source.zone === 'battlefield' && source.saddledTurn === state.turn.number;
    case 'thisRenowned': // CR 702.112b: the designation of the permanent, which no layer changes
      return source.zone === 'battlefield' && source.renowned === true;
    case 'counterPutOnThisThisTurn': // CR 122.6 (Beast, Erudite Aerialist): the turn log, which no layer changes
      return (state.turnLog.countersPutOn ?? []).some(
        (e) =>
          e.object === source.id &&
          (condition.counter === undefined || e.counter === condition.counter) &&
          (condition.by === undefined || e.by === controllerOf(state, source)),
      );
    case 'thisEnteredThisTurn': // D-423 (CR 400.7): the turn log, which no layer changes
      return state.turnLog.entered.some((e) => e.object === source.id);
    case 'amountIs': {
      // D-423: "as long as another Aura is attached to enchanted creature": the count of a filter, read through layers 1, 4 and 5 (`validateCard` allows only `countOf` here).
      if (typeof condition.amount === 'number') return false;
      if (condition.amount.kind === 'countersOn') {
        // CR 122.1, CR 613.8: the counters on the source itself, which no layer changes.
        // Gavel of the Righteous: with no kind named, the counters of every kind added together.
        const have = countersOfKind(source.counters, condition.amount.counter);
        const c = condition.compare;
        return c.cmp === 'atLeast'
          ? have >= c.value
          : c.cmp === 'atMost'
            ? have <= c.value
            : have === c.value;
      }
      // CR 205.2a (delirium): the card types among the cards of a zone outside the battlefield.
      const n =
        condition.amount.kind === 'cardTypesAmong'
          ? cardTypesAmongForSource(
              state,
              condition.amount.filter,
              source,
              condition.amount.permanentOnly === true,
            )
          : condition.amount.kind === 'countOf'
            ? countForSource(state, condition.amount.filter, source)
            : condition.amount.kind === 'partySize' // CR 700.8: the party of the source's controller, through layers 1, 4 and 5
              ? partySizeForSource(state, source)
              : condition.amount.kind === 'devotion' // CR 700.5 (Mogis, God of Slaughter): the mana symbols of the costs of the permanents the controller controls, layers 1 and 2 only
                ? devotionOf(state, controllerOf(state, source), condition.amount.colors)
                : null;
      if (n === null) return false;
      const { cmp, value } = condition.compare;
      return cmp === 'atLeast' ? n >= value : cmp === 'atMost' ? n <= value : n === value;
    }
    case 'playerDealtDamage':
      return playerDealtDamageHolds(state, controllerOf(state, source), condition);
    case 'aPlayerLostLifeThisTurn': {
      // CR 119.3, 102.2 (Rakdos, Lord of Riots): the seats' life lost this turn, which no layer changes; `opponent` leaves out the controller.
      const you = controllerOf(state, source);
      return condition.opponent === true
        ? state.seats.some((s) => s.id !== you && s.lifeLostThisTurn >= condition.atLeast)
        : state.seats.some((s) => !s.hasLost && s.lifeLostThisTurn >= condition.atLeast);
    }
    case 'thisInCombat': // CR 506.4 (Tromokratis): attacking or blocking in the combat in progress, which no layer changes
      return (
        source.zone === 'battlefield' &&
        ((state.combat?.attackers ?? []).some((a) => a.object === source.id) ||
          (state.combat?.blocks ?? []).some((b) => b.blocker === source.id))
      );
    case 'thisAttackedThisTurn': // CR 508.1 (Agent Frank Horrigan): the turn log, which no layer changes
      return state.turnLog.attacked.includes(source.id);
    case 'blockingOrBlockedBy': // CR 506.4, 509.1g (Sting, the Glinting Dagger): the combat in progress, which no layer changes
      return blockingOrBlockedByHolds(state, condition, source);
    case 'attackingAlone': // CR 506.5 (Security Bypass): the combat in progress, which no layer changes
      return attackingAloneHolds(state, condition, source);
    case 'defendingPlayerControlsMostCreatures':
      return defendingPlayerHasMostCreatures(state, source);
    case 'defendingPlayerControlsAtLeast':
      return defendingPlayerControlsAtLeastHolds(state, condition, source);
    case 'attachedIsAttacking': // CR 508.1, 506.4 (Ace's Baseball Bat): the combat in progress, which no layer changes
      return attachedIsAttacking(state, source);
    case 'attachedControlledByAnother': // CR 303.4e, 613.1b (Dog Umbra): the controllers of the source and its host, after layer 2
      return attachedControlledByAnother(state, source);
    case 'spellsCastThisTurn': // CR 601.2i (Lyse Hext): the turn log, which no layer changes
      return spellsCastThisTurnHolds(state, controllerOf(state, source), condition, source.id);
    case 'lifeGainedThisTurn': // D-252: the turn log, which no layer changes
      return lifeGainedThisTurnHolds(state, controllerOf(state, source), condition);
    case 'youLostLifeThisTurn': // CR 119.3 (Essence Channeler): the seat's life lost this turn, which no layer changes
      return youLostLifeThisTurnHolds(state, controllerOf(state, source), condition);
    case 'cardsInGraveyard': // D-229: the number of cards in a zone, which no layer changes
      return cardsInGraveyardHolds(state, controllerOf(state, source), condition);
    case 'cardsInLibrary': // D-331: the number of cards in a zone, which no layer changes
      return cardsInLibraryHolds(state, controllerOf(state, source), condition.compare);
    case 'thisMatches':
      return matchesFilterWith(
        state,
        source,
        // CR 700.9 (Orochi Merge-Keeper): "modified" is read before the layers are settled, like the subject of a static ability (`rules/modified-before-layers.ts`).
        () =>
          condition.filter.modified === true
            ? { ...typeViewOf(state, source), modified: modifiedBeforeLayers(state, source) }
            : typeViewOf(state, source),
        { ...condition.filter, zone: source.zone },
        {
          controller: controllerOf(state, source),
          source: source.id,
          // CR 506.4 (Siege Behemoth): "as long as ~ is attacking": the creatures declared as attackers in the combat in progress, which no layer changes.
          ...(condition.filter.attacking === true
            ? { attackers: (state.combat?.attackers ?? []).map((a) => a.object) }
            : {}),
        },
      );
    case 'objectMatches': {
      // D-179: "as long as this Equipment is attached to a creature": the permanent the source is attached to, against the filter (read as a
      // permanent, so what it is after layers 1, 4 and 5). Only `attached` is read (`validateCard`).
      if (condition.of.kind !== 'attached' || source.attachedTo === null) return false;
      const host = state.objects[source.attachedTo];
      return (
        host !== undefined &&
        matchesFilterWith(
          state,
          host,
          () => typeViewOf(state, host),
          { ...condition.filter, zone: 'battlefield' },
          { controller: controllerOf(state, source), source: source.id },
        )
      );
    }
    case 'paired': // CR 702.95b (D-286): the pair, which no layer changes (`rules/pairing.ts` reads no characteristic)
      return partnerOf(state, source) !== null;
    case 'playerHasDesignation': {
      const holders =
        condition.asTurnBegan === true
          ? monarchAsTurnBegan(state)
          : designationHolders(state, condition.designation);
      return playersOf(state, condition.player, source).some((seat) => holders.includes(seat));
    }
    case 'completedDungeon': // CR 309.7: a count of the player's own, which no layer changes
      return playersOf(state, condition.player, source).some(
        (seat) => (getSeat(state, seat).dungeonsCompleted ?? 0) > 0,
      );
    case 'playerHasRadCounters': // CR 122.1i, 728.1: the rad counters of a player, which no layer changes
      return playersOf(state, condition.player, source).some(
        (seat) => (getSeat(state, seat).rad ?? 0) > 0,
      );
    case 'maxSpeed': // CR 702.179e (speed is 4): the speed of a player, which no layer changes
      return playersOf(state, condition.player, source).some((seat) => hasMaxSpeed(state, seat));
    case 'and':
      return condition.terms.every((t) => staticConditionHolds(state, t, source));
    case 'or':
      return condition.terms.some((t) => staticConditionHolds(state, t, source));
    case 'not':
      return !staticConditionHolds(state, condition.term, source);
    default:
      return false;
  }
}
