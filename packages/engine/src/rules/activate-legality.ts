/**
 * When a seat may activate an ability (CR 602.2, 602.5) and which abilities it may activate. Used
 * both to list the `activate` priority options and to validate the one a seat chooses, so the UI,
 * the AI and `applyAction` cannot disagree.
 */
import type { ObjectId, SeatId } from '../ids';
import { definitionOf, getObject, zoneList } from '../state/ops';
import type { ActivatedAbility, GameObject, GameState } from '../state/types';
import { abilityKey } from './ability-key';
import { workedOutAbility } from './activate-adjust';
import { activationCostRefusal } from './activate-targets';
import { activationLockedByOpponentsPermanent } from './activation-lock';
import { boastActivationLimitOf } from './boast';
import { evaluateCondition } from './conditions';
import { controllerOf } from './control';
import { derive } from './derive';
import { encoreGrantSources } from './derive-statics';
import { discardsByTargetManaValue, holdsCardOfManaValueOf } from './discard-cost';
import { instantSpeedEquipPermitted } from './instant-equip';
import { instantSpeedLoyaltyPermitted } from './instant-loyalty';
import { hasSorceryTiming } from './legality';
import { linkedExileX } from './linked-exile-x';
import { isLoyaltyAbility, loyaltyLimitReached } from './loyalty';
import { loyaltyAbilitiesLocked } from './loyalty-lock';
import { legalModeSets, modalOfAbility } from './modes';
import { activationLockedByName } from './name-locks';
import { hasRestriction } from './restrictions';
import { legalTargets } from './select';
import { splitSecondOnStack } from './split-second';
import { sameControllerFillable } from './target-choice';
import { targetSlotsFillable } from './target-distinct';
import { activationLockedByType } from './typed-activation-lock';

/** Whether `obj`, a card in a graveyard, has an Encore ability that a permanent gave it: its derived abilities hold an activated one that works from the graveyard. */
function encoreGrantedTo(state: GameState, obj: GameObject): boolean {
  return (
    obj.zone === 'graveyard' &&
    derive(state, obj).abilities.some(
      (a) => a.kind === 'activated' && a.functionsIn === 'graveyard',
    )
  );
}

/**
 * Whether the card in a graveyard has a printed ability that functions there (Unearth, D-124; Encore, D-185; Eternalize, D-384). Derived abilities
 * are not computed for every card of a graveyard, which can hold dozens, at every priority: only a card whose
 * face lists the keyword is looked at, and, while a permanent gives Encore to graveyard cards (`grantEncoreToGraveyardCards`, CR 702.141a), the cards of its controller's
 * graveyard too. (An unearth ability a spell grants to a graveyard card is not supported.)
 */
/** An activated ability of the card that works from exile (Greater Gargadon, CR 113.6b): offered only for cards that have one, so the exile is not read card by card otherwise. */
function hasExileAbility(state: GameState, id: ObjectId): boolean {
  const obj = getObject(state, id);
  if (obj.card === null) return false;
  const face = definitionOf(state, obj.card).faces[0];
  return face?.abilities.some((a) => a.kind === 'activated' && a.functionsIn === 'exile') === true;
}

/**
 * A card in the command zone whose printed face has an ability that works there (CR 113.6b): Commander ninjutsu (CR 702.49d) or an activated ability with `functionsIn: 'command'`
 * (Derevi, Empyrial Tactician); no other ability of a card there may be activated.
 */
function hasCommandZoneAbility(state: GameState, id: ObjectId): boolean {
  const obj = getObject(state, id);
  if (obj.card === null) return false;
  const face = definitionOf(state, obj.card).faces[0];
  return (
    face?.abilities.some(
      (a) =>
        (a.kind === 'keyword' && a.keyword.kind === 'ninjutsu' && a.keyword.commander === true) ||
        (a.kind === 'activated' && a.functionsIn === 'command'),
    ) === true
  );
}

function hasGraveyardAbility(state: GameState, id: ObjectId): boolean {
  const obj = getObject(state, id);
  if (obj.card === null) return false;
  const face = definitionOf(state, obj.card).faces[0];
  // CR 702.141a, 613.1f: Encore given to the cards of a graveyard by a permanent on the battlefield.
  if (encoreGrantSources(state).length > 0 && encoreGrantedTo(state, obj)) return true;
  // CR 702.84a, 611.2c (Ghost Ark): Unearth an effect gave the card until the end of the turn.
  if (
    state.continuousEffects.some((e) => e.change.kind === 'grantUnearth' && e.objects.includes(id))
  )
    return true;
  // D-135: an activated ability of the card that says it functions from the graveyard works there too.
  return (
    face?.abilities.some(
      (a) =>
        (a.kind === 'keyword' &&
          (a.keyword.kind === 'unearth' ||
            a.keyword.kind === 'encore' ||
            a.keyword.kind === 'scavenge' ||
            a.keyword.kind === 'eternalize' ||
            a.keyword.kind === 'embalm')) ||
        (a.kind === 'activated' &&
          (a.functionsIn === 'graveyard' || a.alsoFunctionsInGraveyard === true)),
    ) === true
  );
}

/** An activated ability of an object, with its index among the object's derived abilities. */
export interface ActivatedEntry {
  readonly abilityIndex: number;
  readonly ability: ActivatedAbility;
}

/** The activated abilities an object has, wherever it is (Cycling's expansion included). */
export function activatedAbilitiesOf(state: GameState, obj: GameObject): ActivatedEntry[] {
  const out: ActivatedEntry[] = [];
  derive(state, obj).abilities.forEach((ability, abilityIndex) => {
    if (ability.kind === 'activated') out.push({ abilityIndex, ability });
  });
  return out;
}

/**
 * The fingerprint an activation of `ability` is remembered by for its limits (CR 602.5b, 702.177a: "Activate only once each turn", "no more than N times each turn", exhaust;
 * `rules/ability-key.ts`), or undefined for an ability with none of them (its activations need no fingerprint).
 */
export function limitKeyOf(ability: ActivatedAbility): string | undefined {
  return ability.oncePerTurn === true ||
    ability.timesPerTurn !== undefined ||
    ability.exhaust === true
    ? abilityKey(ability)
    : undefined;
}

/**
 * Why `seat` cannot activate ability `abilityIndex` of `obj` now, or null when it can. CR 602.2:
 * only the controller (the owner for a card in hand) activates; CR 113.6b: the ability must be in
 * the zone it functions from; CR 602.5d: "activate only as a sorcery"; CR 602.2b, 601.2c: targets
 * must exist for every slot; CR 602.5b: "activate only if" must hold; CR 118.3: the whole cost must be
 * payable.
 */
export function activationRefusal(
  state: GameState,
  seat: SeatId,
  obj: GameObject,
  abilityIndex: number,
): string | null {
  const entry = activatedAbilitiesOf(state, obj).find((e) => e.abilityIndex === abilityIndex);
  if (entry === undefined) return 'That object has no such activated ability';
  // CR 702.61a: no ability that is not a mana ability is activated while a spell with split second is on
  // the stack (mana abilities and triggered abilities are not activated here, CR 702.61b).
  if (splitSecondOnStack(state)) {
    return 'A spell with split second is on the stack: abilities cannot be activated (CR 702.61a)';
  }
  const { ability } = entry;
  // CR 702.49d (Commander ninjutsu): an ability that also functions in the command zone is activated from there as from its own zone.
  // CR 113.6b (Skyblade's Boon): an ability that functions on the battlefield and in the graveyard is activated from the graveyard as from its own zone.
  const zone =
    obj.emblem === true || (ability.alsoFunctionsInCommandZone === true && obj.zone === 'command')
      ? 'command'
      : ability.alsoFunctionsInGraveyard === true && obj.zone === 'graveyard'
        ? 'graveyard'
        : (ability.functionsIn ?? 'battlefield');
  if (obj.zone !== zone) return `That ability works only from the ${zone}`;
  // CR 602.5 (Galadriel group 3): "Its activated abilities can't be activated this turn": a permanent such an effect named has none to activate (a mana ability, a loyalty ability and
  // the abilities of a keyword included, CR 605.1a, 606.1).
  // The abilities activated here are never mana abilities, so "unless they're mana abilities" (CR 605.1a) stops them too.
  if (
    zone === 'battlefield' &&
    (hasRestriction(state, obj, 'cantActivateAbilities') ||
      hasRestriction(state, obj, 'cantActivateNonManaAbilities'))
  ) {
    return 'The activated abilities of that permanent cannot be activated';
  }
  // CR 602.5, 607.2d (Phyrexian Revoker): "Activated abilities of sources with the chosen name can't be activated": wherever the source is.
  if (activationLockedByName(state, obj)) {
    return 'The activated abilities of a source with the chosen name cannot be activated';
  }
  // CR 602.5, 605.1a, 109.2 (Null Rod, Linvala, Keeper of Silence): "Activated abilities of artifacts can't be activated."
  if (activationLockedByType(state, obj)) {
    return 'An ability of a permanent stops the activated abilities of that kind of permanent';
  }
  // CR 101.2, 602.5 (Grand Abolisher): "During your turn, your opponents can't ... activate abilities of artifacts, creatures, or enchantments."
  if (activationLockedByOpponentsPermanent(state, seat, obj)) {
    return "An opponent's permanent stops you from activating abilities of that kind of object (CR 101.2)";
  }
  if (ability.activator === 'opponents') {
    // CR 602.2: "Only your opponents may activate this ability": a player the permanent's controller is an opponent of (CR 102.2).
    if (zone !== 'battlefield' || controllerOf(state, obj) === seat) {
      return 'Only an opponent of the controller may activate that ability';
    }
  } else if (ability.activator === 'attackedPlayer') {
    // CR 602.2, 506.3, 508.5 (Capricopian): "Only the player this creature is attacking may activate this ability": the creature attacks a player, and `seat` is that player.
    // An attack on a planeswalker or a battle is not an attack on a player, so then nobody may activate it.
    const attack = state.combat?.attackers.find((a) => a.object === obj.id);
    if (zone !== 'battlefield' || attack?.target.kind !== 'player' || attack.target.seat !== seat) {
      return 'Only the player that creature is attacking may activate that ability';
    }
  } else if (ability.activator === 'anyPlayer') {
    // CR 602.2 (Xantcha, Sleeper Agent): "Any player may activate this ability": the object says otherwise, so every player in the game may, its controller too.
    if (zone !== 'battlefield' || state.seats[seat]?.hasLost !== false) {
      return 'That ability can be activated only from the battlefield, by a player in the game';
    }
  } else if (zone === 'battlefield' ? controllerOf(state, obj) !== seat : obj.owner !== seat) {
    return 'You cannot activate an ability of an object you do not control';
  }
  // CR 606.3: a loyalty ability is activated only any time you could cast a sorcery, ...
  const loyalty = isLoyaltyAbility(ability.cost);
  // CR 606.1, 101.2 (The Immortal Sun): "Players can't activate planeswalkers' loyalty abilities."
  if (loyalty && loyaltyAbilitiesLocked(state, obj)) {
    return "Loyalty abilities of planeswalkers can't be activated (CR 606.1, 101.2)";
  }
  // CR 606.1, 606.3 (Sarkhan the Masterless, Sparkshaper Visionary): a planeswalker that is no longer a planeswalker (it is a creature for the turn) keeps its loyalty abilities, and
  // they may still be activated, once each turn, as the rulings say: the ability is the permanent's, not the type's.
  // CR 606.3 (Jace's Machinations): an effect may let the player activate a loyalty ability of some planeswalkers any time they could cast an instant; it changes only the
  // timing of the loyalty ability, never a `timing: 'sorcery'` restriction of its own.
  if (
    !hasSorceryTiming(state, seat) &&
    ((ability.timing === 'sorcery' &&
      !(ability.equip === true && instantSpeedEquipPermitted(state, seat))) ||
      (loyalty && !instantSpeedLoyaltyPermitted(state, seat, obj)))
  ) {
    return 'That ability can be activated only at sorcery speed';
  }
  // ... and only if no player has activated a loyalty ability of that permanent this turn, or fewer times than a static ability allows (D-200).
  if (loyalty && loyaltyLimitReached(state, obj)) {
    return 'A loyalty ability of that permanent was already activated this turn (CR 606.3)';
  }
  // CR 602.5b: the limits below stay with the ability of this object, wherever it now stands in the object's list of abilities (`limitKeyOf`).
  const key = limitKeyOf(ability);
  // CR 602.5b (D-139): "Activate only once each turn": this object's ability was not activated yet this turn. CR 702.142a (Birgi): a Boast ability may be allowed more times.
  if (ability.oncePerTurn === true) {
    const used = state.turnLog.activated.filter(
      (a) => a.object === obj.id && a.ability === key,
    ).length;
    const allowed = ability.boast === true ? boastActivationLimitOf(state, obj) : 1;
    if (used >= allowed) {
      return allowed === 1
        ? 'That ability can be activated only once each turn'
        : `That ability can be activated no more than ${allowed} times this turn`;
    }
  }
  // CR 602.5b: "Activate no more than twice each turn": this object's ability was activated fewer times than allowed this turn.
  if (
    ability.timesPerTurn !== undefined &&
    state.turnLog.activated.filter((a) => a.object === obj.id && a.ability === key).length >=
      ability.timesPerTurn
  ) {
    return `That ability can be activated no more than ${ability.timesPerTurn} times each turn`;
  }
  // CR 702.177a (issue 345): an exhaust ability may be activated only once.
  if (ability.exhaust === true && key !== undefined && obj.exhaustUsed?.includes(key) === true) {
    return 'That exhaust ability was already activated';
  }
  // CR 602.2b: the X of an ability is announced before its targets, so whether an X could give it a target is asked with X open.
  const ctx = { controller: seat, source: obj.id, xUnannounced: true as const };
  // CR 602.5b: "Activate only if you control five or more lands" is read as it is activated, for
  // the one who activates it, with the permanent as the source.
  if (
    ability.activateOnlyIf !== undefined &&
    !evaluateCondition(state, ability.activateOnlyIf, ctx)
  ) {
    return 'That ability can be activated only if its condition holds';
  }
  // CR 700.2a: a modal ability needs a legal choice of modes (a mode with no legal target is not offered).
  const modal = modalOfAbility(ability);
  // CR 115.3, 602.2b (issue 638): "another target": the slots that must differ are filled together, not each on its own.
  const targetable =
    modal === null
      ? targetSlotsFillable(ability.targets ?? [], (spec) => legalTargets(state, spec, ctx)) &&
        // CR 115.1, 109.4 (Goblin Welder): the slots that must have one controller are filled together.
        sameControllerFillable(state, ability.targets ?? [], ctx)
      : legalModeSets(state, modal, ctx).length > 0;
  if (!targetable) return 'That ability has no legal targets';
  // Kozilek, the Great Distortion (CR 202.3, 602.2b): "Discard a card with mana value X: Counter target spell with mana value X" needs a spell the hand holds a card of the same mana value for.
  if (
    discardsByTargetManaValue(ability.cost) &&
    !(ability.targets?.[0] === undefined
      ? false
      : legalTargets(state, ability.targets[0], ctx).some(
          (t) => t.kind === 'object' && holdsCardOfManaValueOf(state, seat, t.id),
        ))
  ) {
    return 'No spell has the mana value of a card in your hand';
  }
  // D-135: the cost as it stands now (a life amount worked out); CR 601.2f, 602.2b: its mana with X in it, the increases and the reductions applied.
  const adjusted = workedOutAbility(state, seat, obj, ability);
  // CR 107.3a, 602.2b: "X can't be 0": the cost must be payable with X = 1.
  // With no "X can't be 0", X is left unasked so a cost naming X by a card's mana value (Osgir) is checked for every X.
  // CR 107.3a, 202.3, 607.2a (Prototype Portal): "X is the mana value of that card" is no choice: with no card exiled with the permanent the ability cannot be activated, and with one the
  // cost is checked for that X alone.
  const fixedX = ability.xFromLinkedExile === true ? linkedExileX(state, obj) : undefined;
  if (fixedX === null) return 'No card is exiled with that permanent, so X has no value';
  const minX = fixedX ?? (ability.xNotZero === true ? 1 : undefined);
  // CR 601.2c, 601.2f, 602.2b (D-425, Kopala, Wayta): the targets are chosen before the total cost is determined, so a discount or a tax by the target is looked at for the legal ones.
  const stuck = activationCostRefusal({ state, seat, source: obj, ability: adjusted }, minX);
  return stuck === null ? null : `You cannot pay for that ability: ${stuck}`;
}

/**
 * Every `activate` option `seat` has now: its battlefield permanents, command-zone emblems (CR 114.4), then the cards in its hand (Cycling) and graveyard (Unearth, CR 702.84a, D-124).
 */
export function activatableAbilities(
  state: GameState,
  seat: SeatId,
): { object: ObjectId; abilityIndex: number }[] {
  const out: { object: ObjectId; abilityIndex: number }[] = [];
  const candidates = [
    // Every permanent: an ability only opponents may activate is offered on the others' permanents (CR 602.2); `activationRefusal` decides which.
    ...state.battlefield,
    ...zoneList(state, 'command', seat).filter(
      (id) => state.objects[id]?.emblem === true || hasCommandZoneAbility(state, id),
    ),
    ...zoneList(state, 'hand', seat),
    ...zoneList(state, 'graveyard', seat).filter((id) => hasGraveyardAbility(state, id)),
    // CR 113.6b, 702.62b (Greater Gargadon): the cards of the seat in exile whose ability works only while they are suspended; `activationRefusal` asks that they are.
    ...zoneList(state, 'exile', seat).filter((id) => hasExileAbility(state, id)),
  ];
  for (const id of candidates) {
    const obj = getObject(state, id);
    const ownedBySeat = obj.zone !== 'battlefield' || controllerOf(state, obj) === seat;
    for (const { abilityIndex, ability } of activatedAbilitiesOf(state, obj)) {
      // Another player's permanent offers only what its ability lets an opponent activate (CR 602.2).
      if (!ownedBySeat && ability.activator === undefined) continue;
      if (activationRefusal(state, seat, obj, abilityIndex) === null) {
        out.push({ object: id, abilityIndex });
      }
    }
  }
  return out;
}
