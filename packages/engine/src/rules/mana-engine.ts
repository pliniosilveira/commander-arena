/**
 * Mana abilities and paying costs (CR 605, 106, 118, 601.2g-h).
 *
 * Mana abilities do not use the stack and may be activated while a cost is being paid (CR 605.3a,
 * 605.3b). Fetch lands are not mana abilities and are not handled here.
 *
 * A mana ability can cost mana ("{1}, {T}: Add {U}{B}", with hybrid symbols too: "{R/W}, {T}: Add
 * {R}{R}, {R}{W}, or {W}{W}"), life ("{T}, Pay 1 life: Add one mana of any color") and can do
 * something besides making mana ("~ deals 1 damage to you", CR 605.1a). Activating one by hand pays a
 * mana cost from the mana pool (CR 605.3a: the player taps other sources first); the payment planner
 * plans one level of such abilities itself (see mana/payment.ts). The abilities a permanent has and
 * what using one takes are in `mana-abilities.ts`, the sources of a payment and the plan for one in
 * `mana-sources.ts`; this file activates one by hand and applies a plan.
 */

import type { ManaAbility } from '../ast/types';
import { COLORS } from '../characteristics';
import type { ObjectId, SeatId } from '../ids';
import { addToPool, type PaymentPlan, parseManaCost, planPayment } from '../mana';
import type { ManaColor, ManaObject, ManaRestriction, ManaRider } from '../mana/types';
import type { GameEvent } from '../state/events';
import { getSeat, loseLifeBy, patchSeat } from '../state/ops';
import type { GameObject, GameState, StepId } from '../state/types';
import { manaAbilityCostSymbols } from './activate-adjust';
import { derive } from './derive';
import { runImmediateEffects } from './effects';
import {
  canPayPhysicalCosts,
  exileCostOf,
  exiledPermanentFilterOf,
  isColorChoice,
  manaAbilitiesOf,
  manaCostSymbols,
  manaDiscardCandidates,
  manaExileCandidates,
  manaExiledPermanentCandidates,
  manaSacrificeCandidates,
  manaSacrificeChoice,
  manaSacrificeXCandidates,
  manaTapCandidates,
  outcomeColor,
  payManaAbilityCosts,
  physicalRefusal,
  recordManaActivation,
  removableCounters,
  removeAnyCounterOf,
  sacrificeFilterOf,
  sacrificeXFilterOf,
  showCost,
  tapCountOf,
  tapFilterOf,
  tapXFilterOf,
  withProducedMana,
} from './mana-abilities';
import { manaMultiplier, multipliedOutcome } from './mana-double';
import {
  acceptedCombination,
  canonicalCombination,
  isCombinationProduction,
  productionOutcomes,
  sameCombination,
  spendRestrictionOf,
  spentRiderOf,
} from './mana-outcomes';
import { additionalManaOptions, triggeredManaDamage } from './mana-triggers';
import { manaValueOfCost } from './mana-value';
import {
  activatePlayerMana,
  isPlayerManaAbility,
  payGrantLife,
  playerManaGrants,
  usesOfPlanned,
} from './player-mana';

export {
  canTapForMana,
  isSummoningSick,
  isSummoningSickToActivate,
  manaAbilitiesOf,
  wouldBeSummoningSick,
} from './mana-abilities';

import { abilitiesPayAsAnyColor, withAbilityAnyMana, withAnyColorMana } from './ability-any-color';
import { controllerOf } from './control';

export { payableSources, paymentSources, planFor } from './mana-sources';

/**
 * How the seat's mana pool pays `symbols` as the cost of an ability (CR 605.3a, 118.3): restricted
 * mana that may not be spent on abilities does not count. Null when the pool cannot pay.
 */
function poolPayment(
  state: GameState,
  seat: SeatId,
  symbols: readonly string[],
  obj: GameObject,
): PaymentPlan | null {
  return planPayment({
    cost: parseManaCost(symbols),
    x: 0,
    pool: getSeat(state, seat).manaPool,
    sources: [],
    lifeAvailable: 0,
    ...withAnyColorMana(state, seat),
    // Manascape Refractor (CR 609.4b): mana of any color may pay the cost of an ability of a permanent that says so.
    spell: {
      ability: true,
      ...(abilitiesPayAsAnyColor(state, obj) ? { anyColor: true as const } : {}),
      ...withAbilityAnyMana(state, seat, obj),
    },
  });
}

/**
 * Whether the seat can activate this mana ability now: its {T}, sacrifice and life costs can be
 * paid, its restriction holds and the mana pool holds the mana its cost asks for (CR 605.3a, 118.3,
 * 602.5b). A source that costs mana is therefore listed for a hand tap only once the pool can pay;
 * the payment planner (`paymentSources`) decides about such sources on its own.
 */
export function canActivateManaAbility(
  state: GameState,
  obj: GameObject,
  ability: ManaAbility,
  seat: SeatId,
): boolean {
  if (!canPayPhysicalCosts(state, obj, ability, seat)) return false;
  const symbols = manaAbilityCostSymbols(state, seat, obj, manaCostSymbols(ability));
  return symbols.length === 0 || poolPayment(state, seat, symbols, obj) !== null;
}

function toManaObjects(
  source: ObjectId,
  snow: boolean,
  colors: readonly ManaColor[],
  restriction: ManaRestriction | null = null,
  rider: ManaRider | null = null,
  sourceTypes: readonly string[] = [],
): ManaObject[] {
  return colors.map((color) => ({
    color,
    snow,
    source,
    restriction,
    ...(rider === null ? {} : { rider }),
    // D-183: the card types of the permanent that makes the mana, kept for "mana from an artifact source spent to cast it".
    ...(sourceTypes.length === 0 ? {} : { sourceTypes }),
  }));
}

/**
 * The color the player a mana ability gives its mana to chose (CR 106.1b, 608.2d, Spectral Searchlight): one mana of it goes to their pool, made by the permanent that has the ability.
 * Null when `option` is not one of the five colors.
 */
export function addChosenColorMana(
  state: GameState,
  recipient: SeatId,
  source: ObjectId,
  option: string,
): { state: GameState; events: GameEvent[] } | null {
  const color = COLORS.find((c) => c === option);
  if (color === undefined) return null;
  const obj = state.objects[source];
  const snow = obj !== undefined && derive(state, obj).supertypes.includes('snow');
  const types =
    obj === undefined ? [] : [...derive(state, obj).types, ...derive(state, obj).subtypes];
  return {
    state: patchSeat(state, recipient, {
      manaPool: addToPool(
        getSeat(state, recipient).manaPool,
        toManaObjects(source, snow, [color], null, null, types),
      ),
    }),
    events: [{ kind: 'manaAdded', seat: recipient, count: 1 }],
  };
}

/** The result of activating a mana ability by hand: the new state, or why it was refused. */
export type ActivationResult =
  | {
      readonly state: GameState;
      readonly events: GameEvent[];
      /** The player who must now choose the color of the mana the ability gives them (`ManaAbility.toChosenPlayer`, CR 106.1b, 608.2d); nothing is added until they do. */
      readonly askColor?: SeatId;
    }
  | { readonly error: string };

const refuse = (reason: string): { error: string } => ({
  error: `That mana ability cannot be activated: ${reason}`,
});

/** "{R}{R}, {R}{W}, {W}{W}": the combinations on offer, for a message. */
const listCombinations = (outcomes: readonly (readonly ManaColor[])[]): string =>
  outcomes.map((o) => o.map((m) => `{${m}}`).join('')).join(', ');

/**
 * Which outcome of the ability the player picked (CR 605.3b): a color for a choice of color, a
 * combination for a combination. The refusal names what is on offer.
 */
function pickOutcome(
  name: string,
  ability: ManaAbility,
  outcomes: readonly (readonly ManaColor[])[],
  color: ManaColor | null,
  combination: readonly ManaColor[] | null,
  /** The combination named, when the ability lists only a few of its many (`acceptedCombination`, issue 632). */
  named: readonly ManaColor[] | null = null,
): { chosen: ManaColor[] } | { error: string } {
  if (outcomes.length === 0) return refuse(`${name} makes no mana`);
  if (isCombinationProduction(ability.production)) {
    if (color !== null) {
      return refuse(`${name} makes a combination of mana, not one color: say which combination`);
    }
    if (combination === null) {
      const only = outcomes[0];
      if (outcomes.length === 1 && only !== undefined) return { chosen: [...only] };
      return refuse(`${name} makes one of ${listCombinations(outcomes)}: say which`);
    }
    if (named !== null) return { chosen: [...named] };
    const found = outcomes.find((o) => sameCombination(o, combination));
    return found === undefined
      ? refuse(
          `${name} cannot make ${listCombinations([combination])}, only ${listCombinations(outcomes)}`,
        )
      : { chosen: [...found] };
  }
  if (combination !== null) return refuse(`${name} does not offer a choice of combinations`);
  const offered = outcomes.flatMap((o) => outcomeColor(o) ?? []).join(', ');
  if (color === null) {
    const only = outcomes[0];
    if (outcomes.length === 1 && only !== undefined) return { chosen: [...only] };
    return refuse(`${name} makes mana of a color you choose (${offered}): say which`);
  }
  const found = outcomes.find((o) => outcomeColor(o) === color);
  if (found === undefined) {
    return refuse(
      isColorChoice(ability.production)
        ? `${name} cannot make ${color} mana, only ${offered || 'none'}`
        : `${name} does not offer a choice of color`,
    );
  }
  return { chosen: [...found] };
}

/**
 * Whether a mana activation names a combination of an ability that lists only a few of its many (`acceptedCombination`, issue 632): it is not among the priority
 * options, which hold the few, but `activateManaAbility` takes it, and refuses it for any other reason (the cost, the timing) as it does a listed one.
 */
export function namesUnlistedCombination(
  state: GameState,
  source: ObjectId,
  abilityIndex: number,
  combination: readonly ManaColor[] | undefined,
): boolean {
  const obj = state.objects[source];
  if (obj === undefined) return false;
  const found = manaAbilitiesOf(state, obj).find((m) => m.abilityIndex === abilityIndex);
  if (found === undefined) return false;
  // CR 107.3, 605.3b (Hazel of the Rootbloom): "Tap X untapped tokens you control: Add X mana in any combination of colors" has a play for every X, set of permanents and
  // combination: the options hold a few, and any activation of it is taken to `activateManaAbility`, which checks it against the game as it is now.
  if (tapXFilterOf(found.ability) !== null) return true;
  // CR 107.3, 605.3b (Springjack Pasture): "Sacrifice X Goats": every set of permanents and color is a play.
  if (sacrificeXFilterOf(found.ability) !== null) return true;
  // CR 106.1b, 122.1 (Crucible of the Spirit Dragon): the same for "Remove X storage counters: Add X mana in any combination of colors": a play for every X and combination.
  if (found.ability.production.kind === 'anyCombinationRemoved') return true;
  return (
    combination !== undefined &&
    acceptedCombination(state, obj, found.ability, combination) !== null
  );
}

/**
 * Activates one mana ability by hand (CR 605.3b): pays its costs, adds the mana to the pool, then
 * runs the ability's extra effects ("~ deals 1 damage to you") in the same resolution. A mana cost
 * comes out of the pool, so the player taps the sources that pay for it first (CR 605.3a). A
 * choice of color (`oneOf`, any color, the commander's identity, "could produce") must name a color
 * the ability can make now, and a combination must be one of its combinations. Refusals carry a
 * message the player can read; nothing changes when one is returned.
 */
export function activateManaAbility(
  state: GameState,
  seat: SeatId,
  source: ObjectId,
  abilityIndex: number,
  color: ManaColor | null,
  combination: readonly ManaColor[] | null = null,
  /** The permanent a cost "Sacrifice a Spirit" gives up (D-216, D-222): required when the player has more than one to give up. */
  sacrifice?: ObjectId,
  /** The permanent a cost "Tap an untapped creature you control" taps (D-625): required when the player has more than one to tap. */
  tapped?: ObjectId,
  /** The colors of the additional mana of "adds an additional one mana of any color" (CR 605.1b, 106.1b, 605.3b): required when the land has such an ability on it. */
  extraColors: readonly ManaColor[] | null = null,
  /** The permanents a cost "Tap X untapped tokens you control" taps (Hazel of the Rootbloom): X of them, named by the player; the combination names X colors. */
  tappedMany?: readonly ObjectId[],
  /** The cards a cost "Exile seven cards from your graveyard" exiles (Sunken Palace, CR 118.3, 601.2b): exactly as many as the cost says, named by the player; the oldest are taken when none are named. */
  exiled?: readonly ObjectId[],
  /** The counters a cost "Remove any number of storage counters from this land" removes (Mage-Ring Network): 1 up to the counters on it; one when left out. */
  removed?: number,
  /** The player who gets the mana of an ability that gives it to a player of the controller's choice (`ManaAbility.toChosenPlayer`); absent for the activator themselves. */
  forPlayer?: SeatId,
  /** The permanents a cost "Sacrifice X Goats" sacrifices (Springjack Pasture): X of them, named by the player, none included; the color names all X mana. */
  sacrificedMany?: readonly ObjectId[],
  /** The card a cost "Discard a card" discards (CR 601.2b, 701.9): required when the hand holds more than one. */
  discard?: ObjectId,
): ActivationResult {
  // CR 605.1a, 605.3a (Channel): the mana ability an effect gave the player belongs to no permanent.
  if (isPlayerManaAbility(abilityIndex)) return activatePlayerMana(state, seat, source);
  // A source that does not exist (a stale or invented id in a payManual action) is an illegal
  // action, which the caller answers with an error; it must not throw.
  const obj = state.objects[source];
  if (!obj) return refuse('that permanent is not in the game');
  const found = manaAbilitiesOf(state, obj).find((m) => m.abilityIndex === abilityIndex);
  if (!found) return refuse('that permanent has no such mana ability');
  const name = derive(state, obj).name;
  const stuck = physicalRefusal(state, obj, found.ability, seat);
  if (stuck !== null) return refuse(stuck);
  // CR 605.1a, 608.2d (Victory Chimes, Spectral Searchlight): the mana goes to the player the controller chose, who must still be in the game.
  const recipient = forPlayer !== undefined && forPlayer !== seat ? forPlayer : undefined;
  if (forPlayer !== undefined && found.ability.toChosenPlayer !== true) {
    return refuse(`${name} gives its mana to its controller`);
  }
  if (recipient !== undefined) {
    const there = state.seats[recipient];
    if (there === undefined || there.hasLost) return refuse('that player is not in the game');
  }
  // CR 106.1b: another player who gets one mana of any color chooses the color themselves, so the activation names none.
  const theyChoose = recipient !== undefined && found.ability.production.kind === 'anyColor';
  if (theyChoose && color !== null) {
    return refuse(`${name} gives mana of a color that player chooses`);
  }
  // CR 601.2b, 605.3b, 701.9: the player chooses the card a cost "Discard a card" discards.
  const inHand = manaDiscardCandidates(state, seat, found.ability);
  if (discard !== undefined && !inHand.includes(discard)) {
    return refuse(`${name} cannot discard that card`);
  }
  if (discard === undefined && inHand.length > 1) {
    return refuse(`Choose which card to discard for ${name}`);
  }
  // CR 601.2b, 605.3b (D-222): the player chooses the permanent a cost "Sacrifice a Spirit" gives up. With one candidate there is no choice; with more the
  // activation must name one of them (the engine never picks for a player who is paying by hand).
  if (sacrificeFilterOf(found.ability) !== null) {
    const legal = manaSacrificeCandidates(state, seat, source, found.ability);
    if (sacrifice !== undefined && !legal.includes(sacrifice)) {
      return refuse(`${name} cannot sacrifice that permanent`);
    }
    if (sacrifice === undefined && legal.length > 1) {
      return refuse(`Choose which permanent to sacrifice for ${name}`);
    }
  }
  // CR 601.2b, 605.3b (D-625): the player chooses the permanent a cost "Tap an untapped creature you control" taps, as for a sacrifice.
  // With two or more to tap ("Tap two untapped Foods you control") the player names them all (`tappedMany`); left out, the engine takes its default, as the payment planner does.
  const tapsMany = tapCountOf(found.ability) > 1;
  if (tapFilterOf(found.ability) !== null) {
    const legal = manaTapCandidates(state, seat, source, found.ability);
    if (tapped !== undefined && (tapsMany || !legal.includes(tapped))) {
      return refuse(`${name} cannot tap that permanent`);
    }
    if (!tapsMany && tapped === undefined && legal.length > 1) {
      return refuse(`Choose which permanent to tap for ${name}`);
    }
    const named = tappedMany ?? [];
    if (tapsMany && named.length > 0) {
      const count = tapCountOf(found.ability);
      if (named.length !== count || new Set(named).size !== count) {
        return refuse(`${name} taps exactly ${count} different permanents`);
      }
      if (!named.every((id) => legal.includes(id))) {
        return refuse(`${name} cannot tap those permanents`);
      }
    }
  }
  // CR 118.3, 601.2b, 605.3b (Sunken Palace): the player chooses the cards a cost "Exile seven cards from your graveyard" exiles: exactly that many, distinct, of the cards the cost may exile.
  const exileCost = exileCostOf(found.ability);
  // Food Chain (CR 601.2b, 605.3b): the player chooses the permanent a cost "Exile a creature you control" exiles.
  const exiledKind = exiledPermanentFilterOf(found.ability);
  if (exiledKind !== null) {
    const legal = manaExiledPermanentCandidates(state, seat, source, found.ability);
    const named = exiled ?? [];
    if (named.length > 1 || (named[0] !== undefined && !legal.includes(named[0]))) {
      return refuse(`${name} cannot exile that permanent`);
    }
    if (named.length === 0 && legal.length > 1) {
      return refuse(`Choose which permanent to exile for ${name}`);
    }
  } else if (exileCost === null && exiled !== undefined && exiled.length > 0) {
    return refuse(`${name} exiles no cards from a graveyard`);
  }
  if (exileCost !== null && exiled !== undefined && exiled.length > 0) {
    const legal = manaExileCandidates(state, seat, source, found.ability);
    if (exiled.length !== exileCost.count || new Set(exiled).size !== exiled.length) {
      return refuse(
        `${name} exiles exactly ${exileCost.count} different cards from your graveyard`,
      );
    }
    if (!exiled.every((id) => legal.includes(id))) {
      return refuse(`${name} cannot exile those cards`);
    }
  }
  // CR 118.3, 122.1, 601.2b, 605.3b (Mage-Ring Network): "Remove any number of storage counters from this land: Add {C} for each storage counter removed this way": the player chooses how many
  // counters as the ability is activated, from one up to the counters there are; the mana is that many.
  const removesAny = removeAnyCounterOf(found.ability) !== null;
  if (!removesAny && removed !== undefined) {
    return refuse(`${name} removes no number of counters`);
  }
  const removing = removed ?? 1;
  if (removesAny) {
    const most = removableCounters(obj, found.ability);
    if (!Number.isSafeInteger(removing) || removing < 1 || removing > most) {
      return refuse(
        `${name} removes from 1 to ${most} ${removeAnyCounterOf(found.ability)} counters, not ${removing}`,
      );
    }
    if (color !== null) {
      return refuse(`${name} makes one mana for each counter removed: no color to choose`);
    }
    // CR 106.1b, 107.3, 605.3b (Crucible of the Spirit Dragon): "Add X mana in any combination of colors": X is the number of counters removed, and the activation names the color of each mana.
    if (found.ability.production.kind === 'anyCombinationRemoved') {
      const listed = found.ability.production.colors;
      const colors: readonly ManaColor[] = listed ?? COLORS;
      const named = combination ?? [];
      if (named.length !== removing || !named.every((c) => colors.includes(c))) {
        return refuse(
          `${name} adds as much mana as the counters you remove (${removing}), each of one of ${
            listed === undefined ? 'the five colors' : `the colors ${listed.join(', ')}`
          }`,
        );
      }
      // Haruspex (CR 106.1b): "X mana of any one color": every mana is of the same color.
      if (found.ability.production.oneColor === true && new Set(named).size > 1) {
        return refuse(`${name} adds mana of one color`);
      }
    } else if (combination !== null) {
      return refuse(`${name} makes one mana for each counter removed: no color to choose`);
    }
  }
  // CR 107.3, 601.2b, 605.3b (Hazel of the Rootbloom): "Tap X untapped tokens you control: Add X mana in any combination of colors": the player chooses X as the ability is
  // activated by naming the permanents they tap, and the color of each mana the ability adds; both are checked against the game as it is now.
  const tapX = tapXFilterOf(found.ability) !== null;
  if (!tapX && !tapsMany && tappedMany !== undefined && tappedMany.length > 0) {
    return refuse(`${name} taps no number of permanents`);
  }
  let xChosen: ManaColor[] | null = null;
  if (tapX) {
    const many = tappedMany ?? [];
    const legal = manaTapCandidates(state, seat, source, found.ability);
    if (color !== null) return refuse(`${name} makes a combination of mana, not one color`);
    if (tapped !== undefined) return refuse(`${name} taps the permanents of a list, not one`);
    if (new Set(many).size !== many.length) return refuse(`${name} cannot tap a permanent twice`);
    if (!many.every((id) => legal.includes(id))) {
      return refuse(`${name} cannot tap those permanents`);
    }
    const colors: readonly ManaColor[] = COLORS;
    const named = combination ?? [];
    if (named.length !== many.length || !named.every((c) => colors.includes(c))) {
      return refuse(
        `${name} adds as much mana as the permanents you tap (${many.length}), each of one of the five colors`,
      );
    }
    xChosen = canonicalCombination(named);
  }
  // CR 107.3, 601.2b, 605.3b (Springjack Pasture): "Sacrifice X Goats: Add X mana of any one color": the player chooses X by naming the permanents, and the one color.
  const sacrificesX = sacrificeXFilterOf(found.ability) !== null;
  if (!sacrificesX && sacrificedMany !== undefined && sacrificedMany.length > 0) {
    return refuse(`${name} sacrifices no number of permanents`);
  }
  let sacrificedColors: ManaColor[] | null = null;
  if (sacrificesX) {
    const many = sacrificedMany ?? [];
    const legal = manaSacrificeXCandidates(state, seat, source, found.ability);
    if (sacrifice !== undefined) return refuse(`${name} sacrifices the permanents of a list`);
    if (combination !== null) return refuse(`${name} makes mana of one color`);
    if (new Set(many).size !== many.length || !many.every((id) => legal.includes(id))) {
      return refuse(`${name} cannot sacrifice those permanents`);
    }
    if (many.length > 0 && (color === null || color === 'C')) {
      return refuse(`${name} adds mana of one color: choose W, U, B, R or G`);
    }
    sacrificedColors = many.map(() => color as ManaColor);
  }
  // CR 605.3b, 202.3, 701.21a (Illuminor Szeras): "Add an amount of {B} equal to the sacrificed creature's mana value": the permanent the cost gives up, read before it goes.
  const perValue =
    found.ability.production.kind === 'perSacrificedManaValue' ? found.ability.production : null;
  const sacrificedKind = perValue === null ? null : sacrificeFilterOf(found.ability);
  const sacrificedId =
    sacrificedKind === null
      ? null
      : manaSacrificeChoice(state, seat, source, sacrificedKind, sacrifice);
  if (perValue !== null) {
    if (color !== null || combination !== null) {
      return refuse(`${name} makes one mana for each point of mana value: no color to choose`);
    }
    if (sacrificedId === null) return refuse(`you control nothing to sacrifice for ${name}`);
  }
  const sacrificedObject = sacrificedId === null ? undefined : state.objects[sacrificedId];
  const sacrificedValue =
    sacrificedObject === undefined
      ? 0
      : manaValueOfCost(derive(state, sacrificedObject).manaCost, sacrificedObject);
  // Food Chain (CR 202.3, 605.3b): "X is 1 plus the exiled creature's mana value", read before it is exiled, all of the one color named.
  const perExiled =
    found.ability.production.kind === 'perExiledManaValue' ? found.ability.production : null;
  let exiledValue = 0;
  if (perExiled !== null) {
    if (combination !== null || color === null || color === 'C') {
      return refuse(`${name} adds mana of one color: choose W, U, B, R or G`);
    }
    const legal = manaExiledPermanentCandidates(state, seat, source, found.ability);
    const givenId = exiled?.[0] ?? legal[0];
    const given = givenId === undefined ? undefined : state.objects[givenId];
    if (given === undefined) return refuse(`you control nothing to exile for ${name}`);
    exiledValue = perExiled.plus + manaValueOfCost(derive(state, given).manaCost, given);
  }
  const picked = theyChoose
    ? { chosen: [] as ManaColor[] }
    : perValue !== null
      ? // CR 614.1a (Mana Reflection): the mana of the mana value is made twice as much too.
        {
          chosen: multipliedOutcome(
            Array.from({ length: sacrificedValue }, () => perValue.mana),
            manaMultiplier(state, obj, found.ability),
          ),
        }
      : perExiled !== null
        ? // CR 614.1a (Mana Reflection): the mana of the exiled creature is made twice as much too.
          {
            chosen: multipliedOutcome(
              Array.from({ length: exiledValue }, () => color as ManaColor),
              manaMultiplier(state, obj, found.ability),
            ),
          }
        : sacrificedColors !== null
          ? // CR 614.1a (Mana Reflection): the mana the sacrificed permanents name is made twice as much too.
            {
              chosen: multipliedOutcome(
                sacrificedColors,
                manaMultiplier(state, obj, found.ability),
              ),
            }
          : xChosen !== null
            ? // CR 614.1a (Mana Reflection): the mana the permanents tapped as the cost name is made twice as much too.
              { chosen: multipliedOutcome(xChosen, manaMultiplier(state, obj, found.ability)) }
            : removesAny && found.ability.production.kind === 'anyCombinationRemoved'
              ? // CR 614.1a (Mana Reflection): the mana the counters removed as the cost name is made twice as much too.
                {
                  chosen: multipliedOutcome(
                    canonicalCombination(combination ?? []),
                    manaMultiplier(state, obj, found.ability),
                  ),
                }
              : removesAny
                ? // CR 614.1a (Mana Reflection): the outcome of this many counters, doubled as every mana the permanent makes is.
                  {
                    chosen: [
                      ...(productionOutcomes(state, obj, found.ability)[removing - 1] ?? []),
                    ],
                  }
                : pickOutcome(
                    name,
                    found.ability,
                    productionOutcomes(state, obj, found.ability),
                    color,
                    combination,
                    combination === null
                      ? null
                      : acceptedCombination(state, obj, found.ability, combination),
                  );
  if ('error' in picked) return picked;
  const chosen = picked.chosen;
  const snow = derive(state, obj).supertypes.includes('snow');
  let working = state;
  const symbols = manaAbilityCostSymbols(working, seat, obj, manaCostSymbols(found.ability));
  if (symbols.length > 0) {
    // CR 605.3a, 118.3: the cost is paid from the mana already in the pool.
    const plan = poolPayment(working, seat, symbols, obj);
    if (plan === null) {
      return refuse(
        `${name} costs ${showCost(symbols)}, which your mana pool does not hold: tap other sources first`,
      );
    }
    const spent = new Set(plan.fromPool);
    working = patchSeat(working, seat, {
      manaPool: getSeat(working, seat).manaPool.filter((_, i) => !spent.has(i)),
    });
  }
  const paid = payManaAbilityCosts(
    working,
    seat,
    source,
    found.ability,
    sacrifice,
    tapped,
    undefined,
    tappedMany,
    exiled,
    removesAny ? removing : undefined,
    sacrificedMany,
    discard,
  );
  // CR 605.4a (D-139): the triggered mana abilities of "whenever you tap a permanent for {C}" resolve at once, into the same pool.
  // Mana given to another player is not the tapping player's: the additional mana of those triggers is not asked for it (a limit, `docs/ROADMAP.md`).
  const alternatives =
    recipient === undefined ? additionalManaOptions(working, obj, found.ability, chosen) : [[]];
  const only = alternatives[0];
  let extra: ManaColor[];
  if (alternatives.length === 1 && only !== undefined) {
    if (extraColors !== null && extraColors.length > 0) {
      return refuse(`${name} adds no additional mana of a color you choose`);
    }
    extra = only;
  } else if (extraColors === null || extraColors.length === 0) {
    return refuse(`Choose the color of the additional mana ${name} makes (W, U, B, R or G)`);
  } else {
    const named = alternatives.find((a) => a.join('') === extraColors.join(''));
    if (named === undefined) {
      return refuse(
        `${name} cannot add ${extraColors.join('')} as the additional mana: choose one of ${alternatives.map((a) => a.join('')).join(', ')}`,
      );
    }
    extra = named;
  }
  const made = [...chosen, ...extra];
  // CR 106.4, 605.1a: the mana is added to the pool of the player the ability gives it to.
  const poolSeat = recipient ?? seat;
  let next = patchSeat(
    recordManaActivation(paid.state, source, abilityIndex, found.ability, seat),
    poolSeat,
    {
      manaPool: addToPool(
        getSeat(paid.state, poolSeat).manaPool,
        toManaObjects(
          source,
          snow,
          made,
          spendRestrictionOf(found.ability, obj),
          spentRiderOf(found.ability, source),
          // D-183: the card types and (Cataclysmic Prospecting, "mana from a Desert") the subtypes of the source, as they were when the mana was made.
          [...derive(state, obj).types, ...derive(state, obj).subtypes],
        ),
      ),
    },
  );
  const events: GameEvent[] = withProducedMana(paid.events, source, chosen);
  if (made.length > 0) events.push({ kind: 'manaAdded', seat: poolSeat, count: made.length });
  const also = found.ability.also ?? [];
  if (also.length > 0) {
    const extra = runImmediateEffects(
      next,
      seat,
      source,
      also,
      sacrificesX ? (sacrificedMany ?? []) : undefined,
    );
    next = extra.state;
    events.push(...extra.events);
  }
  // CR 605.1b, 605.4a (Barbflare Gremlin): "Then that land deals 1 damage to that player": the triggered mana ability's damage, dealt by the land to the player who tapped it, with the mana.
  const hurt = runManaTriggerDamage(next, seat, obj, found.ability, chosen);
  next = hurt.state;
  events.push(...hurt.events);
  return theyChoose && recipient !== undefined
    ? { state: next, events, askColor: recipient }
    : { state: next, events };
}

/** The damage of the triggered mana abilities that trigger as `tapped` is tapped for `produced` (`triggeredManaDamage`): the land deals it to `seat`, who tapped it. */
function runManaTriggerDamage(
  state: GameState,
  seat: SeatId,
  tapped: GameObject,
  ability: ManaAbility,
  produced: readonly ManaColor[],
): { state: GameState; events: GameEvent[] } {
  let next = state;
  const events: GameEvent[] = [];
  for (const amount of triggeredManaDamage(state, tapped, ability, produced)) {
    const out = runImmediateEffects(next, seat, tapped.id, [
      { kind: 'dealDamage', amount, to: { kind: 'you' } },
    ]);
    next = out.state;
    events.push(...out.events);
  }
  return { state: next, events };
}

/**
 * Applies a payment plan: spends pool mana, taps sources, keeps unspent produced mana (CR 106.4). `riders` are what the mana that was spent
 * carries (D-151): the riders of the pool mana used and of the sources tapped whose mana was not left over.
 */
export function applyPaymentPlan(
  state: GameState,
  seat: SeatId,
  plan: PaymentPlan,
  lifeToPay: number,
): {
  state: GameState;
  events: GameEvent[];
  riders: ManaRider[];
  /** The card types of the source of each mana the plan spent on the cost itself (`PaymentPlan.spentTypes`, D-183). */
  spent: readonly (readonly string[])[];
  /** How many of that mana was from a snow source (`PaymentPlan.spentSnow`, D-260). */
  spentSnow: number;
  /** The color of each of that mana (`PaymentPlan.spentColors`, issue 310). */
  spentColors: readonly ManaColor[];
  /** `PaymentPlan.spentSnowUnits`, in the order of `spentColors`. */
  spentSnowUnits: readonly boolean[];
  /** The permanents (or other sources) whose mana was spent, in whole or in part, each once (CR 601.2h; "mana produced by ~"). */
  spentSources: readonly ObjectId[];
} {
  const events: GameEvent[] = [];
  const riders: ManaRider[] = [];
  const spent = new Set(plan.fromPool);
  for (const [i, m] of getSeat(state, seat).manaPool.entries()) {
    if (spent.has(i) && m.rider !== undefined) riders.push(m.rider);
  }
  let next = state;
  const spentSources = new Set<ObjectId>(
    getSeat(state, seat)
      .manaPool.filter((_, i) => spent.has(i))
      .map((m) => m.source),
  );
  const pool = getSeat(next, seat).manaPool.filter((_, i) => !spent.has(i));
  next = patchSeat(next, seat, { manaPool: addToPool(pool, plan.leftover) });
  for (const tap of plan.taps) {
    if (isPlayerManaAbility(tap.abilityIndex)) {
      // CR 605.1a, 118.3 (Channel): the life of the ability a player was given is paid; its mana was spent as it was made, or is left over below.
      const grant = playerManaGrants(next, seat).find((g) => g.source === tap.object);
      if (grant !== undefined) {
        const paid = payGrantLife(next, seat, grant, usesOfPlanned(tap.abilityIndex));
        next = paid.state;
        events.push(...paid.events);
      }
      continue;
    }
    const obj = next.objects[tap.object];
    const ability = obj
      ? manaAbilitiesOf(next, obj).find((m) => m.abilityIndex === tap.abilityIndex)?.ability
      : undefined;
    if (!ability) continue;
    // D-625: a cost "Tap an untapped creature you control" leaves alone the other sources of the plan, which are tapped for their mana.
    const paid = payManaAbilityCosts(
      next,
      seat,
      tap.object,
      ability,
      undefined,
      undefined,
      new Set(plan.taps.map((t) => t.object)),
      undefined,
      undefined,
      // CR 118.3 (Mage-Ring Network): the outcome the plan tapped is the number of counters removed minus one, so the source gives up only the counters of the mana the plan asked of it.
      removeAnyCounterOf(ability) === null ? undefined : tap.outcome + 1,
    );
    next = recordManaActivation(paid.state, tap.object, tap.abilityIndex, ability, seat);
    events.push(
      ...withProducedMana(
        paid.events,
        tap.object,
        (obj === undefined ? undefined : productionOutcomes(next, obj, ability)[tap.outcome]) ?? [],
      ),
    );
    const made =
      (obj === undefined ? undefined : productionOutcomes(next, obj, ability)[tap.outcome]) ?? [];
    if (made.length > plan.leftover.filter((m) => m.source === tap.object).length) {
      spentSources.add(tap.object);
    }
    // D-151: mana of a source that was tapped for this payment and not left over was spent on it, with what it carries.
    const rider = spentRiderOf(ability, tap.object);
    if (rider !== null && !plan.leftover.some((m) => m.source === tap.object)) riders.push(rider);
    // The mana was spent as it was made; the ability's other effects still happen (CR 605.3b).
    if ((ability.also?.length ?? 0) > 0) {
      const extra = runImmediateEffects(next, seat, tap.object, ability.also ?? []);
      next = extra.state;
      events.push(...extra.events);
    }
    // CR 605.1b, 605.4a (Barbflare Gremlin): the damage of a triggered mana ability, dealt by the land to the player who tapped it.
    const tappedObject = next.objects[tap.object];
    if (tappedObject !== undefined) {
      const produced = productionOutcomes(next, tappedObject, ability)[tap.outcome] ?? [];
      const hurt = runManaTriggerDamage(next, seat, tappedObject, ability, produced);
      next = hurt.state;
      events.push(...hurt.events);
    }
  }
  if (lifeToPay > 0) {
    const s = getSeat(next, seat);
    next = loseLifeBy(next, seat, lifeToPay);
    events.push({ kind: 'lifeChanged', seat, from: s.life, to: s.life - lifeToPay });
  }
  return {
    state: next,
    events,
    riders,
    spent: plan.spentTypes,
    spentSnow: plan.spentSnow,
    spentColors: plan.spentColors,
    spentSnowUnits: plan.spentSnowUnits ?? [],
    spentSources: [...spentSources],
  };
}

/** The steps of the combat phase that are not its last: mana kept "until end of combat" survives their end (CR 500.5a, 702.189a). */
const STEPS_BEFORE_END_OF_COMBAT: readonly StepId[] = [
  'beginningOfCombat',
  'declareAttackers',
  'declareBlockers',
  'firstStrikeDamage',
  'combatDamage',
];

/** The colors of mana that stay in the pool of `seat` as a step or phase ends (D-151: "You don't lose unspent red mana as steps and phases end"). */
function colorsThatStay(
  state: GameState,
  seat: SeatId,
  endOfTurn: boolean,
): ReadonlySet<ManaColor> {
  const keep = new Set<ManaColor>();
  // The Last Agni Kai: a player effect of the turn (it is gone once the turn's cleanup ends it).
  for (const e of endOfTurn ? [] : state.continuousEffects) {
    if (e.change.kind === 'playerKeepsUnspentMana' && (e.players ?? []).includes(seat)) {
      for (const c of e.change.colors) keep.add(c);
    }
  }
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined || controllerOf(state, obj) !== seat) continue;
    for (const a of derive(state, obj).abilities) {
      if (a.kind === 'static' && a.static.kind === 'unspentManaStays') {
        for (const c of a.static.colors) keep.add(c);
      }
    }
  }
  return keep;
}

/** Whether a permanent `seat` controls makes the mana it would lose become colorless instead (`unspentManaBecomesColorless`). */
function manaBecomesColorless(state: GameState, seat: SeatId): boolean {
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined || controllerOf(state, obj) !== seat) continue;
    if (
      derive(state, obj).abilities.some(
        (a) => a.kind === 'static' && a.static.kind === 'unspentManaBecomesColorless',
      )
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Empties every mana pool (CR 500.5, 106.4), but for the colors a static ability keeps (D-151) and the mana an effect said you don't lose as steps and phases end
 * (D-650: kept until the cleanup step ends, where the "until end of turn" effect that kept it is over).
 */
export function emptyManaPools(
  state: GameState,
  endOfTurn = state.turn.step === 'cleanup',
): { state: GameState; events: GameEvent[] } {
  let next = state;
  const events: GameEvent[] = [];
  for (const seat of state.seats) {
    if (seat.manaPool.length === 0) continue;
    // CR 106.4, 614.1a (issue 81, Omnath): "If you would lose unspent mana, that mana becomes colorless instead": nothing is lost, everything in the pool is colorless.
    if (manaBecomesColorless(state, seat.id)) {
      const colorless = seat.manaPool.map((m) =>
        m.color === 'C' ? m : { ...m, color: 'C' as const },
      );
      next = patchSeat(next, seat.id, { manaPool: colorless });
      continue;
    }
    const keep = colorsThatStay(state, seat.id, endOfTurn);
    // CR 500.5a, 702.189a (Firebending): "until end of combat" lasts through the steps of the combat phase and ends with the end of combat step.
    const inCombat = STEPS_BEFORE_END_OF_COMBAT.includes(state.turn.step);
    const kept = seat.manaPool.filter(
      (m) =>
        keep.has(m.color) ||
        (m.stays === true && !endOfTurn) ||
        (m.staysThroughCombat === true && inCombat),
    );
    const lost = seat.manaPool.length - kept.length;
    if (lost === 0) continue;
    events.push({ kind: 'manaEmptied', seat: seat.id, count: lost });
    next = patchSeat(next, seat.id, { manaPool: kept });
  }
  return { state: next, events };
}
