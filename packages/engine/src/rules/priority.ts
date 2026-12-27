/**
 * Priority (CR 117). Having priority is a decision (SPEC 17.1 A2): the engine asks the seat what
 * to do, with the options computed by the same legality code that validates the answer.
 */
import type { SeatId } from '../ids';
import type { ManaColor } from '../mana/types';
import type { PriorityOption } from '../state/decisions';
import type { GameEvent } from '../state/events';
import { getObject, getSeat, seatsInOrder } from '../state/ops';
import type { GameState } from '../state/types';
import { activatableAbilities } from './activate-legality';
import { turnableObjects } from './face-down-legality';
import {
  alternativeCastObjects,
  blitzGraveyardObjects,
  castableObjects,
  disturbObjects,
  escapeObjects,
  flashbackObjects,
  foretellCastObjects,
  harmonizeObjects,
  jumpStartObjects,
  playableLands,
  retraceObjects,
  sacrificeFromGraveyardObjects,
} from './legality';
import {
  activationChoices,
  discardsHand,
  exileCostOf,
  manaDiscardCandidates,
  manaExileCandidates,
  manaExiledPermanentCandidates,
  manaSacrificeCandidates,
  manaSacrificeXCandidates,
  manaTapCandidates,
  removableCounters,
  sacrificeXFilterOf,
  tapChoiceSets,
  tapCountOf,
  tapXFilterOf,
} from './mana-abilities';
import { canActivateManaAbility, manaAbilitiesOf } from './mana-engine';
import { representativeCombinations } from './mana-outcomes';
import { activatablePlayerMana, PLAYER_MANA_ABILITY } from './player-mana';
import { ignorableSearchLocks } from './search-lock';
import { setPending } from './set-pending';
import { settle } from './settle';
import {
  canBringCompanion,
  canIgnoreSearchLock,
  foretellableObjects,
  plotOptions,
  suspendableObjects,
} from './special-legality';
import { unlockableDoors } from './unlock-legality';

/** The alternative costs listed on a face, in the order their options are offered (D-121). */
const ALTERNATIVES = [
  'free',
  'overload',
  'evoke',
  'dash',
  // CR 702.185a: Warp, from the hand.
  'warp',
  'bestow',
  // CR 702.140a: Mutate.
  'mutate',
  'spectacle',
  'freerunning',
  // CR 702.76a: Prowl.
  'prowl',
  'morph',
  'disguise',
  'tapPermanents',
  'sacrificePermanents',
  'payLife',
  'payMana',
  'impending',
  // CR 702.113a: Awaken.
  'awaken',
  'cleave',
  // CR 702.152a: Blitz, from the hand (and from the graveyard, below).
  'blitz',
  // Sneak: from the hand during the declare blockers step of the caster's turn.
  'sneak',
  // CR 118.9 (Daze), 702.188a (Web-slinging): a permanent returned as part of the cost.
  'returnPermanents',
  'webSlinging',
  // `nextSpellPayLife`: not listed on a face, but granted by an effect (the list of cards is the one of the ordinary cast).
  // CR 701.65a: a card airbent into exile, for {2}.
  'airbend',
  'lifeForMana',
  // Issue 105: `grantEnergyAlternative`, listed beside the ordinary cast when a permanent gives it.
  'energyGrant',
  // Fist of Suns: `grantManaAlternative`, listed beside the ordinary cast when a permanent gives it.
  'manaGrant',
] as const;

export function priorityOptions(state: GameState, seat: SeatId): PriorityOption[] {
  const options: PriorityOption[] = [{ kind: 'pass' }];
  // A card with several faces to choose from has one option per face (CR 709.3, 712.11b, 712.12, 715.3).
  for (const land of playableLands(state, seat)) options.push({ kind: 'playLand', ...land });
  for (const spell of castableObjects(state, seat)) options.push({ kind: 'castSpell', ...spell });
  // CR 118.9 (D-095, D-121): the same cards cast for an alternative cost the card lists, one option for
  // each that can be paid: without paying their mana cost, or for their overload cost.
  for (const alternative of ALTERNATIVES) {
    for (const spell of alternativeCastObjects(state, seat, alternative)) {
      options.push({ kind: 'castSpell', ...spell, alternative });
    }
  }
  // CR 702.34a (Flashback): a card in the graveyard is cast by its alternative cost.
  for (const object of flashbackObjects(state, seat)) {
    options.push({ kind: 'castSpell', object, alternative: 'flashback' });
  }
  // CR 702.133a (Jump-start): a card with jump-start in the graveyard is cast by discarding a card, one option for each.
  for (const object of jumpStartObjects(state, seat)) {
    options.push({ kind: 'castSpell', object, alternative: 'jumpStart' });
  }
  // CR 702.81a (Retrace, D-667): a card with retrace in the graveyard is cast by discarding a land card, one option for each.
  for (const object of retraceObjects(state, seat)) {
    options.push({ kind: 'castSpell', object, alternative: 'retrace' });
  }
  // CR 702.138a (Escape, D-124): a card in the graveyard is cast for its escape cost, one option for each.
  for (const spell of escapeObjects(state, seat)) {
    options.push({ kind: 'castSpell', ...spell, alternative: 'escape' });
  }
  // Issue 159: a card in the graveyard is cast for its "pay {B}{B} and sacrifice two creatures" cost, one option for each.
  for (const object of sacrificeFromGraveyardObjects(state, seat)) {
    options.push({ kind: 'castSpell', object, alternative: 'sacrificeFromGraveyard' });
  }
  // CR 702.152a (Blitz): a card in the graveyard that says it may be cast using its blitz ability is cast for its blitz cost, one option for each.
  for (const object of blitzGraveyardObjects(state, seat)) {
    options.push({ kind: 'castSpell', object, alternative: 'blitz' });
  }
  // CR 702.146a (Disturb): a card in the graveyard is cast as its back face for its disturb cost, one option for each.
  for (const object of disturbObjects(state, seat)) {
    options.push({ kind: 'castSpell', object, face: 1, alternative: 'disturb' });
  }
  // CR 702.180a (Harmonize): a card in the graveyard is cast for its harmonize cost, one option for each.
  for (const object of harmonizeObjects(state, seat)) {
    options.push({ kind: 'castSpell', object, alternative: 'harmonize' });
  }
  // CR 702.143a (Foretell, D-128): a foretold card in exile is cast for its foretell cost, in a later turn.
  for (const object of foretellCastObjects(state, seat)) {
    options.push({ kind: 'castSpell', object, alternative: 'foretell' });
  }
  // CR 116.2f, 116.2h (D-128): the special actions of Suspend and Foretell; they do not use the stack.
  for (const object of suspendableObjects(state, seat)) options.push({ kind: 'suspend', object });
  for (const object of foretellableObjects(state, seat)) options.push({ kind: 'foretell', object });
  // CR 116.2g, 702.139a: the companion, a special action in the owner's main phase with the stack empty.
  if (canBringCompanion(state, seat)) options.push({ kind: 'bringCompanion' });
  // CR 116.2d (Leonin Arbiter): pay to ignore a search lock, any time with priority.
  for (const object of ignorableSearchLocks(state, seat)) {
    if (canIgnoreSearchLock(state, seat, object))
      options.push({ kind: 'ignoreSearchLock', object });
  }
  // CR 702.170a-b: Plot, a special action in the owner's main phase with the stack empty.
  for (const o of plotOptions(state, seat)) options.push({ kind: 'plot', ...o });
  // CR 116.2b, 701.40b (D-310): turning a face-down permanent face up is a special action too, with priority and no other timing.
  for (const object of turnableObjects(state, seat)) options.push({ kind: 'turnFaceUp', object });
  // CR 709.5e, 116: unlocking a locked half of a Room you control is a special action in a main phase of your turn with an empty stack.
  for (const { object, door } of unlockableDoors(state, seat)) {
    options.push({ kind: 'unlockDoor', object, door });
  }
  // Activated abilities that are not mana abilities (CR 602): from the battlefield and from the hand.
  for (const { object, abilityIndex } of activatableAbilities(state, seat)) {
    options.push({ kind: 'activate', object, abilityIndex });
  }
  // Mana abilities may be activated whenever the seat has priority (CR 605.3a).
  // CR 113.6b (Simian Spirit Guide): and the mana abilities of the cards in the hand that work from there.
  for (const id of [...state.battlefield, ...getSeat(state, seat).hand]) {
    const obj = getObject(state, id);
    for (const { abilityIndex, ability } of manaAbilitiesOf(state, obj)) {
      if (!canActivateManaAbility(state, obj, ability, seat)) continue;
      // CR 601.2b, 605.3b (D-222): a cost "Sacrifice a Spirit" is chosen by the player: one option for each permanent they may give up when there are several.
      const gives = manaSacrificeCandidates(state, seat, id, ability);
      // D-625: the same for a cost "Tap an untapped creature you control": one option for each permanent the player may tap when there are several.
      const taps = manaTapCandidates(state, seat, id, ability);
      // CR 107.3, 605.3b (Hazel of the Rootbloom): "Tap X untapped tokens you control: Add X mana in any combination of colors" has a play for every X, set of permanents and
      // combination, far too many to list: the options hold the plays that tap all of them, with the representative combinations, and `activateManaAbility` takes any other.
      if (sacrificeXFilterOf(ability) !== null) {
        // CR 107.3 (Springjack Pasture): for each X from 1 up, the permanents given up first and each color; any other set, and X of 0, is taken by `activateManaAbility`.
        const give = manaSacrificeXCandidates(state, seat, id, ability);
        for (let x = 1; x <= give.length; x += 1) {
          for (const color of ['W', 'U', 'B', 'R', 'G'] as const) {
            options.push({
              kind: 'activateAbility',
              source: id,
              abilityIndex,
              color,
              sacrificedMany: give.slice(0, x),
            });
          }
        }
        continue;
      }
      if (tapXFilterOf(ability) !== null) {
        if (taps.length === 0) continue;
        for (const combination of representativeCombinations(taps.length)) {
          options.push({
            kind: 'activateAbility',
            source: id,
            abilityIndex,
            color: null,
            combination,
            tappedMany: [...taps],
          });
        }
        continue;
      }
      // CR 106.1b, 118.3, 122.1 (Crucible of the Spirit Dragon): "Remove X storage counters from this land: Add X mana in any combination of colors": for each number of counters from 1 up
      // to the ones it has, the representative combinations of that many mana (`activateManaAbility` takes any other combination that is named).
      if (ability.production.kind === 'anyCombinationRemoved') {
        for (let removed = 1; removed <= removableCounters(obj, ability); removed += 1) {
          // Haruspex (CR 106.1b): "X mana of any one color": one play for each color, all the mana of it.
          const listed =
            ability.production.oneColor === true
              ? (['W', 'U', 'B', 'R', 'G'] as const).map((c) =>
                  Array.from({ length: removed }, () => c as ManaColor),
                )
              : representativeCombinations(removed, ability.production.colors);
          for (const combination of listed) {
            options.push({
              kind: 'activateAbility',
              source: id,
              abilityIndex,
              color: null,
              combination,
              removed,
            });
          }
        }
        continue;
      }
      // Food Chain (CR 605.3b, 406.1): one play for each permanent that may be exiled and each color.
      if (ability.production.kind === 'perExiledManaValue') {
        for (const given of manaExiledPermanentCandidates(state, seat, id, ability)) {
          for (const color of ['W', 'U', 'B', 'R', 'G'] as const) {
            options.push({
              kind: 'activateAbility',
              source: id,
              abilityIndex,
              color,
              exiled: [given],
            });
          }
        }
        continue;
      }
      // CR 605.3b, 202.3, 701.21a (Illuminor Szeras): the mana is the mana value of the permanent given up, so one play for each permanent that may be: the activation names it
      // when there is more than one (`activateManaAbility`).
      if (ability.production.kind === 'perSacrificedManaValue') {
        if (gives.length === 0) continue;
        for (const sacrifice of gives.length >= 2 ? gives : [undefined]) {
          options.push({
            kind: 'activateAbility',
            source: id,
            abilityIndex,
            color: null,
            ...(sacrifice === undefined ? {} : { sacrifice }),
          });
        }
        continue;
      }
      // CR 118.3, 601.2b (Sunken Palace): "Exile seven cards from your graveyard": the player may choose the cards (`Action.exiled`) when the graveyard holds more than the cost exiles;
      // the one option stands for the default choice (the oldest cards), and any valid choice is accepted.
      const exileCost = exileCostOf(ability);
      const exiles = exileCost === null ? [] : manaExileCandidates(state, seat, id, ability);
      const exileInfo =
        exileCost !== null && exiles.length > exileCost.count
          ? { exileCandidates: [...exiles], exileCount: exileCost.count }
          : {};
      // CR 601.2b, 701.9: "Discard a card": one option for each card of the hand, each card being a different play.
      const discards = manaDiscardCandidates(state, seat, ability);
      if (discards.length > 0) {
        for (const choice of activationChoices(state, obj, ability)) {
          for (const discard of discards) {
            options.push({ kind: 'activateAbility', source: id, abilityIndex, ...choice, discard });
          }
        }
        continue;
      }
      // CR 118.3: the option says when its cost discards the hand, so that a player or an agent does not do that unawares.
      const handInfo = discardsHand(ability) ? { discardsHand: true as const } : {};
      for (const choice of activationChoices(state, obj, ability)) {
        if (gives.length >= 2) {
          for (const sacrifice of gives) {
            options.push({
              kind: 'activateAbility',
              source: id,
              abilityIndex,
              ...choice,
              sacrifice,
              ...exileInfo,
            });
          }
        } else if (tapCountOf(ability) > 1 && taps.length > tapCountOf(ability)) {
          // CR 601.2b: "Tap two untapped Foods you control": one option for each way to choose them that differs.
          for (const tappedMany of tapChoiceSets(state, taps, tapCountOf(ability))) {
            options.push({
              kind: 'activateAbility',
              source: id,
              abilityIndex,
              ...choice,
              tappedMany: [...tappedMany],
              ...exileInfo,
            });
          }
        } else if (tapCountOf(ability) === 1 && taps.length >= 2) {
          for (const tapped of taps) {
            options.push({
              kind: 'activateAbility',
              source: id,
              abilityIndex,
              ...choice,
              tapped,
              ...exileInfo,
            });
          }
        } else {
          options.push({
            kind: 'activateAbility',
            source: id,
            abilityIndex,
            ...choice,
            ...exileInfo,
            ...handInfo,
          });
        }
      }
      // CR 605.1a, 608.2d (Victory Chimes, Spectral Searchlight): the mana goes to a player of the controller's choice, one option for each other player still in the game; a color
      // is chosen by that player, not named here.
      if (ability.toChosenPlayer === true) {
        for (const [other, there] of state.seats.entries()) {
          if (other === seat || there.hasLost) continue;
          options.push({
            kind: 'activateAbility',
            source: id,
            abilityIndex,
            color: null,
            forPlayer: other,
          });
        }
      }
    }
  }
  // CR 605.1a, 605.3a (Channel): the mana ability an effect gave the player is on offer while they can pay its life.
  for (const g of activatablePlayerMana(state, seat)) {
    options.push({
      kind: 'activateAbility',
      source: g.source,
      abilityIndex: PLAYER_MANA_ABILITY,
      color: null,
    });
  }
  options.push({ kind: 'concede' });
  return options;
}

export interface Outcome {
  readonly state: GameState;
  readonly events: GameEvent[];
}

/**
 * Gives `seat` priority (CR 117.3). First performs state-based actions until none apply and puts
 * waiting triggered abilities on the stack (CR 117.5, 603.3); that can end the game or ask a
 * decision. `prior` holds the events of the changes that led here: abilities they triggered go on
 * the stack now. The returned events are only those this call produced. Passes in succession are
 * cleared by the caller.
 */
export function grantPriority(
  input: GameState,
  seat: SeatId,
  prior: readonly GameEvent[] = [],
): Outcome {
  const settled = settle({ ...input, turn: { ...input.turn, prioritySeat: seat } }, prior);
  if (settled.state.result) return { state: settled.state, events: settled.events };
  // CR 610.3: a card returning from exile asks a question (the host of an Aura) before priority is given.
  if (settled.paused) return { state: settled.state, events: settled.events };
  if (settled.decision) {
    return { state: setPending(settled.state, settled.decision), events: settled.events };
  }
  // A seat that lost during settling cannot hold priority; pass it to the next seat in turn order.
  let holder = seat;
  if (settled.state.seats[seat]?.hasLost) {
    const next = seatsInOrder(settled.state, seat)[0];
    if (next === undefined) return { state: settled.state, events: settled.events };
    holder = next;
  }
  const state = setPending(
    { ...settled.state, turn: { ...settled.state.turn, prioritySeat: holder } },
    {
      kind: 'priority',
      seat: holder,
      options: priorityOptions(settled.state, holder),
    },
  );
  return { state, events: settled.events };
}
