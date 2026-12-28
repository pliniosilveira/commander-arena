/**
 * What a seat may do with priority (CR 117.1, 601.3, 305, 307.1). Used both to list legal actions
 * and to validate the action a seat chooses, so the UI and the AI cannot diverge from the rules.
 */

import { overloadedText } from '../ast/overload';
import type { AlternativeCost, Condition, Cost, ObjectFilter } from '../ast/types';
import type { CardFace } from '../cards/definition';
import type { CardType } from '../characteristics';
import { CREATURE_TYPES } from '../data/creature-types';
import type { ObjectId, SeatId } from '../ids';
import { definitionOf, getObject, getSeat, opponentsOf, zoneList } from '../state/ops';
import type { GameObject, GameState, LibraryOnceUse } from '../state/types';
import { grantedBlitzOf, grantedEnergyOf, grantedEvokeOf, grantedManaOf } from './alt-cost-grant';
import {
  alternativeOf,
  flashbackCostOf,
  graveyardCostOf,
  hasAftermath,
  hasGift,
  hasModeCosts,
  manaCostAsFlashbackCost,
  mayCastBlitzFromGraveyard,
} from './alt-costs';
import {
  type CastAlternative,
  type CastFrom,
  canPayRequest,
  castAs,
  isNamedAlternative,
  spellXCostOf,
} from './cast-cost';
import { onceCastGrant } from './cast-once';
import {
  castForbiddenByOpponentsPermanent,
  castForbiddenByOwnAbility,
  castHeldToSorceryTiming,
  leastAllowedX,
  withAnnouncedX,
} from './cast-restrictions';
import { sameCreatureType } from './chosen';
import { evaluateCondition } from './conditions';
import { controllerOf } from './control';
import { derive } from './derive';
import { altCostGrantSources, libraryCastSources, onceCastSources } from './derive-statics';
import { emergeCandidates, emergeOf } from './emerge';
import { escapeOf, grantedEscapeOf } from './escape-grant';
import { exiledByYouPermitted } from './exiled-by';
import { hasGrantedFlashback } from './flashback-grant';
import { foretellCostFor } from './foretell-grant';
import { freeCastCards, freeCastSlots } from './free-cast';
import { creatureCardsBarredFromEntering } from './global-statics';
import {
  graveyardCastTypes,
  graveyardPlayPermission,
  otherGraveyardCardsFromLibraries,
} from './graveyard-play';
import { graveyardSpellGrants, otherGraveyardSpellCards } from './graveyard-spell-grants';
import { harmonizeWays } from './harmonize';
import { hasGrantedJumpStart } from './jump-start-grant';
import { hasKeyword } from './keywords';
import { asFace, castableFaces, choosesFace, hasFuse, isOmenFace } from './layouts';
import { libraryLandPermission } from './library-play';
import { anyLibraryTopGrant } from './library-top-grant';
import { linkedExilePlayPermitted } from './linked-exile-play';
import { madnessCostOf } from './madness';
import { hasGrantedRetrace, staticEscapeOf } from './mana-cost-keyword-grant';
import { mayCastHandFree } from './may-effects';
import { isCommanderCardId, isCommanderObject } from './melded';
import { legalModeSets, modalOfSpellText } from './modes';
import { nextSpellFlash, nextSpellFree } from './next-spell';
import { mayPayLifeForMana } from './next-spell-life';
import { offeringCandidates, offeringOf, offeringRequired } from './offering';
import {
  flashPermitted,
  hasSorceryTiming,
  instantSpeedManaOf,
  instantSpeedTapOf,
} from './own-flash';
import { hasGrantedFlashCasting } from './player-flash';
import { preparedPermanentOf } from './prepare';
import { returnFilterOfAlternative } from './return-cost';
import { controlledCandidates, tapCandidates } from './sacrifice';
import { legalTargets, matchesFilter } from './select';
import { sneakCandidates, sneakTimingAllows } from './sneak';
import { splitSecondOnStack } from './split-second';
import { landPlaysAllowed } from './statics';
import { sameControllerFillable, slotCanBeFilled } from './target-choice';
import { costReadsTargets, payableXs, readsSpellTargets } from './target-discount';
import { differentTargetsFillable } from './target-distinct';
import { faceOf, targetSpecsOf } from './target-specs';
import { hasX, xSymbolCount } from './x-value';

export { faceOf, targetSpecsOf } from './target-specs';
export type { CastAlternative, CastFrom };

export { hasSorceryTiming };

/**
 * Instants may be cast any time the seat has priority (CR 304.5); everything else needs sorcery
 * timing. CR 702.8a (Flash): "You may play this card any time you could cast an instant", so a
 * card with flash has the timing of an instant, in the same windows and no others. Flash is read
 * from the card's derived abilities in the zone it is cast from (hand or command zone).
 */
export function timingAllows(state: GameState, seat: SeatId, obj: GameObject): boolean {
  return castTiming(state, seat, obj).allowed;
}

/**
 * When the spell `obj` may be cast (`allowed`), and what that asks of the choice of targets: with `onlyIf` the spell may be cast now only because of its own
 * conditional flash ("You may cast this spell as though it had flash if it targets a commander", D-408, CR 601.3b, 601.3d), so one of its targets must meet that
 * condition. Null when the timing needs nothing of the targets.
 */
export function castTiming(
  state: GameState,
  seat: SeatId,
  obj: GameObject,
  /** The card in the library when it is cast with a `castFromTopOfLibrary` permission (no alternative cost): the cast "this way" of its `asThoughFlash`. */
  fromTop: GameObject | null = null,
): { readonly allowed: boolean; readonly onlyIf: Condition | null } {
  const types = derive(state, obj).types;
  const free = { allowed: true, onlyIf: null } as const;
  if (types.includes('instant') || hasKeyword(state, obj, 'flash')) return free;
  // CR 601.3b (D-139): "You may cast artifact spells as though they had flash": a permanent of the caster's gives the permission.
  if (flashPermitted(state, seat, obj)) return free;
  // CR 601.3b (Elsha of the Infinite): "If you cast a spell this way, you may cast it as though it had flash": the permission to cast the top card of the library carries the timing.
  if (fromTop !== null && libraryCastPermission(state, seat, fromTop)?.asThoughFlash === true) {
    return free;
  }
  // CR 601.3b (Alchemist's Refuge): "You may cast spells this turn as though they had flash": an effect of this turn gives the permission.
  if (hasGrantedFlashCasting(state, seat, obj)) return free;
  // CR 601.3b (Progenitor's Icon): "The next spell of the chosen type you cast this turn can be cast as though it had flash."
  if (nextSpellFlash(state, seat, obj)) return free;
  if (hasSorceryTiming(state, seat)) return free;
  return ownFlashPermission(state, seat, obj) ?? { allowed: false, onlyIf: null };
}

export { instantSpeedManaOf, instantSpeedTapOf };

/**
 * CR 307.1, 601.3b, 603.7 (Necromancy): whether casting the spell with the face `face` now makes the permanent it becomes get the delayed sacrifice of the rider "If you cast it any
 * time a sorcery couldn't have been cast, the controller of the permanent it becomes sacrifices it at the beginning of the next cleanup step" (`castAsThoughFlash` with `spells: this` and
 * `sacrificeIfCastAtInstantSpeed`): the face has the rider and `seat` could not cast a sorcery at this moment (it is not their main phase with an empty stack, CR 307.1). Read as the
 * spell is cast, before it moves to the stack.
 */
export function castAtInstantSpeedRider(
  state: GameState,
  seat: SeatId,
  face: CardFace | null,
): boolean {
  if (
    !(face?.abilities ?? []).some(
      (a) =>
        a.kind === 'static' &&
        a.static.kind === 'castAsThoughFlash' &&
        'kind' in a.static.spells &&
        a.static.sacrificeIfCastAtInstantSpeed === true,
    )
  ) {
    return false;
  }
  return !hasSorceryTiming(state, seat);
}

/**
 * CR 601.3b, 601.3d, 113.6d (D-408): the spell's own permission to be cast as though it had flash (`castAsThoughFlash` with `spells: this`, on the face being
 * cast). With no condition, or one that holds as the spell is cast, it is plain permission. A `spellTargets` condition is read as CR 601.3b and 601.3d say: the
 * caster may begin to cast the spell as though it had flash when the targets they choose could meet it, so the permission is there and the targets are
 * restricted to what the condition's filter matches. Null when the face has no such ability that applies.
 */
function ownFlashPermission(
  state: GameState,
  seat: SeatId,
  spell: GameObject,
): { readonly allowed: true; readonly onlyIf: Condition | null } | null {
  const byTarget: Condition[] = [];
  for (const a of faceOf(state, spell)?.abilities ?? []) {
    if (
      a.kind !== 'static' ||
      a.static.kind !== 'castAsThoughFlash' ||
      !('kind' in a.static.spells)
    ) {
      continue;
    }
    // Tegwyll's Scouring (CR 601.2h): the permission costs the tapping of permanents, so it is there only while that many untapped ones the caster controls can be tapped.
    if (
      a.static.instantSpeedTap !== undefined &&
      tapCandidates(state, seat, spell.id, a.static.instantSpeedTap.filter).length <
        a.static.instantSpeedTap.count
    ) {
      continue;
    }
    if (a.condition === undefined) return { allowed: true, onlyIf: null };
    if (readsSpellTargets(a.condition)) {
      byTarget.push(a.condition);
    } else if (evaluateCondition(state, a.condition, { controller: seat, source: spell.id })) {
      return { allowed: true, onlyIf: null };
    }
  }
  // CR 702.48a (Offering): a permanent of the quality may be sacrificed, which lets the spell be cast any time its caster could cast an instant.
  if (
    byTarget.length === 0 &&
    offeringOf(faceOf(state, spell)) !== null &&
    offeringCandidates(state, seat, spell.id, faceOf(state, spell)).length > 0
  ) {
    return { allowed: true, onlyIf: null };
  }
  const [first, ...others] = byTarget;
  if (first === undefined) return null;
  return {
    allowed: true,
    onlyIf: others.length === 0 ? first : { kind: 'or', terms: [first, ...others] },
  };
}

/**
 * CR 305.2: whether the seat may play this card as a land now, as `face` (the face of a modal
 * double-faced card the player chooses, CR 712.12; 0 for every other card). Only the face played is
 * looked at (CR 712.11c): it must be a land.
 */
/**
 * CR 305.1, 305.2a, 305.3 (D-145): whether `seat` may play the land card `obj` as the effect of a resolving spell or ability allows ("You may play
 * the exiled card without paying its mana cost"): it is the seat's own turn and they have a land play left. The card is in their hand, in exile or (a target of the effect) in their graveyard.
 * The timing of a land play (a main phase, an empty stack) is not asked: the effect is what lets them play it now.
 */
export function canPlayLandByEffect(state: GameState, seat: SeatId, obj: GameObject): boolean {
  if (
    obj.card === null ||
    (obj.zone !== 'hand' &&
      obj.zone !== 'exile' &&
      obj.zone !== 'graveyard' &&
      obj.zone !== 'library')
  ) {
    return false;
  }
  // D-149 (CR 702.75a, 608.2g): a card in exile is the effect's to name, whoever owns it (a Hideaway permanent that changed controller lets its
  // new controller play the card its old one exiled); a card in a hand is the player's own.
  // CR 404.1 (Horde of Notions: "play target Elemental card from your graveyard"): a card of a graveyard is the player's own to play.
  // Djinn of Wishes (CR 701.20a, 608.2g): "You may play that card": the card revealed on top of the player's own library.
  if (
    (obj.zone === 'hand' || obj.zone === 'graveyard' || obj.zone === 'library') &&
    obj.owner !== seat
  ) {
    return false;
  }
  if (state.turn.activeSeat !== seat || barredLand(state, obj)) return false;
  return getSeat(state, seat).landsPlayedThisTurn < landPlaysAllowed(state, seat);
}

/** CR 101.2 (Grafdigger's Cage): a creature land of a graveyard or a library can't enter, so it isn't played. */
function barredLand(state: GameState, obj: GameObject, face = 0): boolean {
  return (
    (obj.zone === 'graveyard' || obj.zone === 'library') &&
    creatureCardsBarredFromEntering(state) &&
    derive(state, asFace(obj, face)).types.includes('creature')
  );
}

/**
 * CR 702.170d: whether `obj` is a plotted card its owner `seat` may cast from exile without paying its mana cost: it became plotted in an earlier turn. The timing (a main phase with an
 * empty stack) is checked where the cast is decided (`canCast`).
 */
export function mayCastPlotted(state: GameState, seat: SeatId, obj: GameObject): boolean {
  return (
    obj.zone === 'exile' &&
    obj.owner === seat &&
    obj.plottedTurn !== undefined &&
    state.turn.number > obj.plottedTurn
  );
}

/**
 * CR 601.2, 305.1, 611.2a (D-151): whether an effect ("You may play that card this turn") lets `seat` cast or play the card `obj` in exile: a
 * `playPermission` of the seat that names this very object (a card that left exile is a new one, CR 400.7) and has not ended.
 */
/** CR 903.3, 508.1 (issue 101): whether `seat` declared a commander of theirs as an attacker this turn (any combat phase; a commander that has died since still counts). */
function attackedWithCommanderThisTurn(state: GameState, seat: SeatId): boolean {
  return state.turnLog.attackedWith.some((a) => {
    if (a.seat !== seat) return false;
    const obj = state.objects[a.object];
    // CR 903.3b-c: a melded or merged permanent is a commander when one of its cards is.
    return obj !== undefined && isCommanderObject(state, obj);
  });
}

/** CR 111.1, 508.1 (Neyali, Suns' Vanguard): whether `seat` declared a token as an attacker this turn (any combat phase; a token that has left the battlefield still counts). A token put onto the battlefield attacking was never declared (CR 508.4). */
function attackedWithTokenThisTurn(state: GameState, seat: SeatId): boolean {
  return state.turnLog.attackedWith.some((a) => a.seat === seat && a.token === true);
}

/** CR 701.65a (Airbend): whether `seat` may cast `obj`, a card airbent into exile, for {2} rather than its mana cost. */
function airbendPermitted(state: GameState, seat: SeatId, obj: GameObject): boolean {
  return (
    obj.zone === 'exile' &&
    state.continuousEffects.some(
      (e) =>
        e.change.kind === 'playPermission' &&
        e.change.airbend === true &&
        e.change.seat === seat &&
        e.objects.includes(obj.id),
    )
  );
}

export function mayPlayFromExile(
  state: GameState,
  seat: SeatId,
  obj: GameObject,
  asLand = false,
  /**
   * Lorehold group 2 (CR 118.9): `true` asks for a permission to cast the card without paying its mana cost, which is the alternative cost `free` and no other way; `false` (the
   * default) for one that lets it be cast paying its cost. A card with both is cast either way.
   */
  free = false,
  /**
   * Nashi (CR 118.9): `true` asks for a permission whose spell is cast by paying life equal to its mana value (`mayPlay.lifeForMana`), the alternative cost `lifeForMana` and no other way;
   * `false` (the default) for one that lets it be cast another way.
   */
  life = false,
  /**
   * The face cast, when a spell is asked about (`castFrom`): "cast noncreature spells from among cards you exiled" (Haldan, Avid Arcanist, CR 601.2a) is no permission to cast a creature
   * face. Left out, the card as a whole.
   */
  face: number | undefined = undefined,
): boolean {
  return (
    obj.zone === 'exile' &&
    // CR 601.2a, 305.1, 604.1 (Haldan, Avid Arcanist): "you may play lands and cast noncreature spells from among cards you exiled that have fetch counters on them": a permission of a permanent that pays the ordinary cost.
    ((!free && !life && exiledByYouPermitted(state, seat, obj, asLand, face)) ||
      // CR 607.2a, 601.2a (Evendo Brushrazer): "you may play cards exiled with this creature", a permission of a static ability that pays the ordinary cost: no free or life alternative.
      // Valgavoth (CR 118.9): or one whose spells are cast by paying life (`life`).
      (!free && linkedExilePlayPermitted(state, seat, obj, asLand, life)) ||
      state.continuousEffects.some(
        (e) =>
          e.change.kind === 'playPermission' &&
          e.change.seat === seat &&
          e.objects.includes(obj.id) &&
          // Lobelia (CR 118.9, 305.1): a land is played whatever the permission says about the mana cost of a spell: "without paying its mana cost" is no cost to a land.
          (asLand || (e.change.free === true) === free) &&
          (asLand || (e.change.lifeForMana === true) === life) &&
          // Airbend (CR 701.65a): only the alternative cost `airbend` (`airbendPermitted`).
          e.change.airbend !== true &&
          // Warp (CR 702.185a): "after the current turn has ended".
          (e.change.afterTurn === undefined || state.turn.number > e.change.afterTurn) &&
          // "You may cast it this turn" (Lorehold group 1): a permission to cast is none to play a land.
          !(asLand && e.change.castOnly === true) &&
          // Vivien, Champion of the Wilds (CR 601.2): "you may cast it if it's a creature spell": the permission is for a creature card only.
          (e.change.creatureSpellsOnly !== true || derive(state, obj).types.includes('creature')) &&
          // Issue 101 (Neriv, CR 903.3): "during any turn you attacked with a commander".
          (e.change.whenAttackedWithCommander !== true ||
            attackedWithCommanderThisTurn(state, seat)) &&
          // Neyali, Suns' Vanguard (CR 111.1): "during any turn you attacked with a token".
          (e.change.whenAttackedWithToken !== true || attackedWithTokenThisTurn(state, seat)) &&
          // Flameshape (CR 601.2, 611.2b): "you may play them if you control a Wizard": the condition holds as the card is cast or played.
          (e.change.onlyIf === undefined ||
            evaluateCondition(state, e.change.onlyIf, { controller: seat, source: obj.id })),
      ))
  );
}

/**
 * "If that spell would be put into a graveyard, put it on the bottom of its owner's library instead" (Lorehold group 2, CR 614.1a): whether the spell cast from exile with the
 * permission of `free` kind that names `obj` carries the rider. It does when every permission of that kind that names the card carries it: a player who has another permission to
 * cast the card without the rider uses that one, as they may choose, so the rider is not forced on them.
 */
export function playPermissionBottoms(
  state: GameState,
  seat: SeatId,
  obj: GameObject,
  free: boolean,
): boolean {
  const grants = state.continuousEffects.filter(
    (e) =>
      e.change.kind === 'playPermission' &&
      e.change.seat === seat &&
      e.objects.includes(obj.id) &&
      (e.change.free === true) === free,
  );
  return (
    obj.zone === 'exile' &&
    grants.length > 0 &&
    grants.every((e) => e.change.kind === 'playPermission' && e.change.bottomInstead === true)
  );
}

/**
 * CR 601.2, 305.1, 611.2a (D-327): whether an effect ("Mill a card. You may play that card this turn.") lets `seat` cast or play the card `obj` in a
 * graveyard: a `playPermission` of the seat that names this very object (a card that left the graveyard is a new one, CR 400.7) and has not ended.
 * The effect names only cards the seat owns (`runMayPlay`).
 */
export function mayPlayFromGraveyard(
  state: GameState,
  seat: SeatId,
  obj: GameObject,
  asLand = false,
): boolean {
  return (
    obj.zone === 'graveyard' &&
    obj.owner === seat &&
    state.continuousEffects.some(
      (e) =>
        e.change.kind === 'playPermission' &&
        e.change.seat === seat &&
        e.objects.includes(obj.id) &&
        !(asLand && e.change.castOnly === true),
    )
  );
}

/** Whether an effect ("you may play lands and cast spells from your graveyard", `mayCastSpells.lands`) lets `seat` play the card of their graveyard `obj` as a land (CR 305.1). */
export function mayPlayLandByGraveyardEffect(
  state: GameState,
  seat: SeatId,
  obj: GameObject,
): boolean {
  return (
    obj.zone === 'graveyard' &&
    state.continuousEffects.some(
      (e) =>
        e.change.kind === 'castPermission' &&
        e.change.lands === true &&
        grantsCast(state, e, seat, obj),
    )
  );
}

/**
 * Whether such an effect covers `obj`: "cast spells" covers every face of the card that can be cast (CR 709.3, 712.11b, 715.3) and any alternative cost it has
 * (CR 118.9).
 */
function wholeCardGranted(state: GameState, seat: SeatId, obj: GameObject): boolean {
  return obj.owner === seat && mayPlayLandByGraveyardEffect(state, seat, obj);
}

export function canPlayLand(state: GameState, seat: SeatId, obj: GameObject, face = 0): boolean {
  if (obj.card === null) return false;
  // D-151: a land card in exile an effect lets the player play ("You may play that card this turn").
  const fromExile = obj.zone === 'exile' && mayPlayFromExile(state, seat, obj, true);
  // D-232: a land card in the graveyard a permanent lets its controller play once each turn; D-327: or an effect let them play this turn.
  const fromGraveyard =
    obj.zone === 'graveyard' &&
    (mayPlayFromGraveyard(state, seat, obj, true) ||
      mayPlayLandByGraveyardEffect(state, seat, obj) ||
      graveyardPlayPermission(state, seat, obj, true) !== null);
  // CR 305.1, 401.5: the top card of the library, when a permanent lets its controller play lands from there ("You may play lands from the top of your library").
  const fromLibrary = libraryLandPermission(state, seat, obj);
  if (!fromExile && !fromGraveyard && !fromLibrary && (obj.zone !== 'hand' || obj.owner !== seat)) {
    return false;
  }
  if (!castableFaces(definitionOf(state, obj.card)).includes(face)) return false;
  if (!derive(state, asFace(obj, face)).types.includes('land')) return false;
  if (barredLand(state, obj, face)) return false;
  if (!hasSorceryTiming(state, seat)) return false; // CR 305.1, 305.3
  // CR 305.2a, 305.2b: the lands already played this turn against the number the seat can play (D-125).
  return getSeat(state, seat).landsPlayedThisTurn < landPlaysAllowed(state, seat);
}

/**
 * "If that spell would be put into your graveyard, exile it instead" (D-359, CR 614.1a): whether the card in `obj`'s graveyard is cast with the rider of the cast
 * permission an effect gave it. It is so when every `castPermission` that names the card carries the rider and the card has no other way to be cast from the graveyard
 * (its own "you may cast this card from your graveyard", a permission to play it): a player who has both uses the one with no rider, as they may choose, so the rider
 * is not forced on them.
 */
/** Whether an effect that names `obj` lets `seat` cast it from the graveyard of any player (`mayCast.anyGraveyard`, issue 159). */
function grantedFromAnyGraveyard(state: GameState, seat: SeatId, obj: GameObject): boolean {
  return state.continuousEffects.some(
    (e) =>
      e.change.kind === 'castPermission' &&
      e.change.seat === seat &&
      e.change.anyGraveyard === true &&
      e.objects.includes(obj.id),
  );
}

/** The cards in any graveyard that an effect lets `seat` cast now (issue 159): the ones the cast permissions name. */
function anyGraveyardCastable(state: GameState, seat: SeatId): ObjectId[] {
  return state.continuousEffects
    .filter(
      (e) =>
        e.change.kind === 'castPermission' &&
        e.change.seat === seat &&
        e.change.anyGraveyard === true,
    )
    .flatMap((e) => e.objects)
    .filter((id) => state.objects[id]?.zone === 'graveyard' && state.objects[id]?.owner !== seat);
}

/** Whether the continuous effect is a cast permission for `seat` that covers the card `obj` of their graveyard: a named card, or (issue 159) a filter every matching card meets. */
function grantsCast(
  state: GameState,
  e: GameState['continuousEffects'][number],
  seat: SeatId,
  obj: GameObject,
): boolean {
  if (e.change.kind !== 'castPermission' || e.change.seat !== seat) return false;
  // CR 715.3 (Hildibrand Manderville): a permission to cast "as an Adventure" is the Adventure half's alone (`mayCastAdventureFromGraveyard`), never the card's normal cast.
  if (e.change.adventureOnly === true) return false;
  if (e.change.spells === undefined) return e.objects.includes(obj.id);
  // Whispersteel Dagger (CR 601.2): a permission for the graveyard of another player covers no card of this seat's own.
  if (e.change.graveyardOf !== undefined && e.change.graveyardOf !== obj.owner) return false;
  return matchesFilter(
    state,
    obj,
    { ...e.change.spells, zone: 'graveyard' },
    { controller: seat, source: obj.id },
  );
}

export function castPermissionExiles(state: GameState, seat: SeatId, obj: GameObject): boolean {
  if (obj.zone !== 'graveyard') return false;
  // A card of another player's graveyard (The Great Work) is covered by the filter permissions that reach it.
  const grants =
    obj.owner === seat
      ? state.continuousEffects.filter((e) => grantsCast(state, e, seat, obj))
      : graveyardSpellGrants(state, seat, obj);
  if (grants.length === 0) return false;
  if (!grants.every((e) => e.change.kind === 'castPermission' && e.change.exileInstead === true))
    return false;
  if (mayPlayFromGraveyard(state, seat, obj)) return false;
  const face = faceOf(state, obj);
  return !(
    face?.abilities.some(
      (a) =>
        a.kind === 'static' &&
        a.static.kind === 'castFromGraveyard' &&
        a.static.using === undefined &&
        (a.condition === undefined ||
          evaluateCondition(state, a.condition, { controller: seat, source: obj.id })),
    ) ?? false
  );
}

/**
 * CR 113.6b, 601.2a (Squee, the Immortal): whether the card `obj` in exile has the permission "You may cast this card from your graveyard or from exile" (`castFromGraveyard` with
 * `orExile`) and its condition holds, for its owner `seat`. The ability is read from the card's front face, which is what it is in exile (CR 712.8a).
 */
export function mayCastFromExileByOwnAbility(
  state: GameState,
  seat: SeatId,
  obj: GameObject,
): boolean {
  if (obj.zone !== 'exile' || obj.owner !== seat || obj.card === null) return false;
  const face = faceOf(state, obj);
  return (
    face?.abilities.some(
      (a) =>
        a.kind === 'static' &&
        a.static.kind === 'castFromGraveyard' &&
        a.static.orExile === true &&
        (a.condition === undefined ||
          evaluateCondition(state, a.condition, { controller: seat, source: obj.id })),
    ) ?? false
  );
}

/**
 * CR 715.3, 601.2 (Hildibrand Manderville): whether an effect ("you may cast it from your graveyard as an Adventure until the end of your next turn") lets `seat` cast the Adventure half
 * of `obj`, a card in their own graveyard: a `castPermission` of the seat that names this very object (a card that left the graveyard is a new one, CR 400.7) and has not ended.
 */
export function mayCastAdventureFromGraveyard(
  state: GameState,
  seat: SeatId,
  obj: GameObject,
): boolean {
  if (obj.zone !== 'graveyard' || obj.owner !== seat || obj.card === null) return false;
  const def = definitionOf(state, obj.card);
  if (def.layout !== 'adventure' || isOmenFace(def)) return false;
  return state.continuousEffects.some(
    (e) =>
      e.change.kind === 'castPermission' &&
      e.change.seat === seat &&
      e.change.adventureOnly === true &&
      e.objects.includes(obj.id),
  );
}

/**
 * CR 113.6b, 604.2 (D-133): whether the card has the permission "You may cast this card from your graveyard [as long as
 * ...]" and its condition holds now, for its owner `seat` as "you" and the card as "this". The ability is read from the card's
 * front face, which is what it is in the graveyard (CR 712.8a). Or (D-135) an effect gave it a permission for this turn.
 */
export function mayCastFromGraveyard(state: GameState, seat: SeatId, obj: GameObject): boolean {
  if (obj.zone !== 'graveyard') return false;
  // Issue 159, CR 601.2: "You may cast target creature card in a graveyard this turn" names a card of any player's graveyard.
  // Whispersteel Dagger (CR 601.2, 108.3): or a permission to cast a spell from the graveyard of the player an event was about, which is not the seat's own.
  if (obj.owner !== seat) {
    return (
      grantedFromAnyGraveyard(state, seat, obj) || graveyardSpellGrants(state, seat, obj).length > 0
    );
  }
  // D-135, CR 611.2a: "You may cast target Zombie creature card from your graveyard this turn" gave this card, as it is now
  // (a card that moved is a new object, CR 400.7), the permission until the end of the turn.
  if (state.continuousEffects.some((e) => grantsCast(state, e, seat, obj))) {
    return true;
  }
  // D-327, CR 601.2: "Mill a card. You may play that card this turn." lets the owner cast the card they milled.
  if (mayPlayFromGraveyard(state, seat, obj)) return true;
  const face = faceOf(state, obj);
  if (face === null) return false;
  return face.abilities.some(
    (a) =>
      a.kind === 'static' &&
      a.static.kind === 'castFromGraveyard' &&
      // CR 702.152a: "using its blitz ability" is a permission for the blitz cost only (`castZone`), not to cast the card for its mana cost.
      a.static.using === undefined &&
      (a.condition === undefined ||
        evaluateCondition(state, a.condition, { controller: seat, source: obj.id })),
  );
}

/**
 * CR 601.3 (D-151): the permission a static ability of a permanent `seat` controls gives to cast `obj` from the top of its owner's library ("creature spells
 * with power 4 or greater"), or null when none does: `obj` is the top card of the seat's own library and is a spell the ability's filter matches, as the
 * card it is. `gainsHaste` is whether the spell then becomes a permanent with haste until end of turn.
 */
export function libraryCastPermission(
  state: GameState,
  seat: SeatId,
  obj: GameObject,
  /**
   * The X announced for the spell (CR 107.3a, 202.3e), once it is: a filter of mana value ("spells with mana value 4 or greater", Glarb, Calamity's Augur) is read with the mana value
   * that X gives it. Left out, a card with {X} in its mana cost matches when some X would make it match: the caster must then announce such an X (the Scryfall ruling of 2024-07-26
   * on Glarb, Calamity's Augur; `libraryXAllowed`).
   */
  x?: number,
): {
  readonly gainsHaste: boolean;
  readonly source: ObjectId;
  /** CR 601.3b (Elsha of the Infinite): a permission that matches says "you may cast it as though it had flash". */
  readonly asThoughFlash: boolean;
  /** The Fourth Doctor: only a once-each-turn permission matches, so the cast uses it. */
  readonly once?: LibraryOnceUse;
} | null {
  if (obj.zone !== 'library' || obj.owner !== seat || obj.card === null) return null;
  if (getSeat(state, seat).library[0] !== obj.id) return null;
  let gainsHaste = false;
  let asThoughFlash = false;
  let allowed: ObjectId | null = null;
  let once: LibraryOnceUse | undefined;
  for (const source of libraryCastSources(state)) {
    if (controllerOf(state, source.object) !== seat) continue;
    if (
      source.once === true &&
      (state.turnLog.oncePerTurnGrants ?? []).includes(source.object.id)
    ) {
      continue;
    }
    if (
      source.condition !== undefined &&
      !evaluateCondition(state, source.condition, { controller: seat, source: source.object.id })
    ) {
      continue;
    }
    if (!librarySpellMatches(state, seat, obj, source.spells, source.object.id, x)) continue;
    if (source.once === true) {
      once ??= {
        source: source.object.id,
        ...(source.createsToken === undefined ? {} : { createsToken: source.createsToken }),
      };
      continue;
    }
    allowed ??= source.object.id;
    if (source.gainsHaste) gainsHaste = true;
    if (source.asThoughFlash) asThoughFlash = true;
  }
  if (allowed !== null) return { gainsHaste, source: allowed, asThoughFlash };
  return once === undefined ? null : { gainsHaste, source: once.source, asThoughFlash, once };
}

/** The greatest X tried for a mana-value filter of a permission to cast from the top of a library (the engine's own bound on X, `MAX_X`, is far above it). */
const MOST_LIBRARY_X = 60;

/**
 * CR 601.3, 202.3e, 107.3a: whether the top card `obj` is a spell `spells` describes. A filter that reads no mana value, or a card with no {X} in its mana cost, is read on the card as it
 * is in the library. Otherwise the mana value is that of the spell with the announced `x`, or, before X is announced, with some X up to `MOST_LIBRARY_X` (Glarb, Calamity's Augur: "If the
 * top card of your library has {X} in its mana cost, you must choose a value of X that makes that spell's mana value 4 or greater in order to cast it.").
 */
function librarySpellMatches(
  state: GameState,
  seat: SeatId,
  obj: GameObject,
  spells: ObjectFilter,
  source: ObjectId,
  x: number | undefined,
): boolean {
  const ctx = { controller: seat, source };
  const cost = derive(state, obj).manaCost;
  if (!JSON.stringify(spells).includes('"manaValue') || cost === null || xSymbolCount(cost) === 0) {
    return matchesFilter(state, obj, { ...spells, zone: 'library' }, ctx);
  }
  const asSpell = (value: number): GameObject => ({ ...withAnnouncedX(obj, value), zone: 'stack' });
  if (x !== undefined) return matchesFilter(state, asSpell(x), { ...spells, zone: 'stack' }, ctx);
  for (let value = 0; value <= MOST_LIBRARY_X; value += 1) {
    if (matchesFilter(state, asSpell(value), { ...spells, zone: 'stack' }, ctx)) return true;
  }
  return false;
}

/** The least X from `from` up with which a permission lets `seat` cast the top card `obj` of their library (`libraryCastPermission`), or null when none does. */
function leastLibraryX(
  state: GameState,
  seat: SeatId,
  obj: GameObject,
  from: number,
): number | null {
  for (let x = from; x <= MOST_LIBRARY_X; x += 1) {
    if (libraryCastPermission(state, seat, obj, x) !== null) return x;
  }
  return null;
}

/**
 * CR 601.2b, 601.3 (Glarb, Calamity's Augur): for a spell being cast from the top of its owner's library with a permission of a static ability, whether the X announced keeps it a spell
 * the permission lets the caster cast; null for every other cast (nothing to check). `casting` is the cast under way: its `snapshot` holds the card as it was on top of the library.
 */
export function libraryXAllowed(
  casting: NonNullable<GameState['casting']>,
  alternative: CastAlternative | undefined,
): ((x: number) => boolean) | null {
  if (casting.fromZone !== 'library' || alternative !== undefined) return null;
  const before = casting.snapshot;
  const card = before.objects[casting.from];
  if (card === undefined || libraryCastPermission(before, casting.seat, card) === null) return null;
  return (x) => libraryCastPermission(before, casting.seat, card, x) !== null;
}

/**
 * Where the seat could cast this object from, or null (CR 601.2a, 903.8). Without an alternative
 * that is the hand, or the command zone for the seat's commander, or exile for a card its owner
 * exiled on an Adventure, which is cast as its normal face, not as the Adventure again (CR 715.3d).
 * With `flashback` it is the owner's graveyard, for a card with the keyword that is an instant or
 * sorcery (CR 702.34a); a card in the graveyard without it, or a flashback cast from anywhere
 * else, is not castable. Flashback is read from the front face only (`validateCard` refuses it
 * elsewhere). The `free` alternative cost is cast from the same zones as no alternative at all. With `escape`
 * (CR 702.138a, D-124) it is the owner's graveyard too, for a card whose front face lists an escape cost, of any
 * card type but a land; the other named alternatives are cast from the hand and the command zone only.
 */
/** CR 113.6b, 101.2 (Haakon, Stromgald Scourge): the card says it is cast from the graveyard "but not from anywhere else", read from the face being cast. */
function onlyCastFromGraveyard(state: GameState, obj: GameObject, faceIndex: number): boolean {
  if (obj.zone === 'graveyard' || obj.card === null) return false;
  return (
    definitionOf(state, obj.card).faces[faceIndex]?.abilities.some(
      (a) =>
        a.kind === 'static' &&
        a.static.kind === 'castFromGraveyard' &&
        a.static.onlyFromGraveyard === true,
    ) ?? false
  );
}

export function castZone(
  state: GameState,
  seat: SeatId,
  obj: GameObject,
  alternative?: CastAlternative,
  faceIndex = 0,
): CastFrom | null {
  // CR 722.3c (D-214): the copy of a prepare spell is cast from exile by the controller of the prepared permanent it was made for, for as long as that
  // permanent is on the battlefield and prepared; there are no alternative costs for it.
  if (obj.prepareOf !== undefined) {
    return alternative === undefined &&
      obj.zone === 'exile' &&
      preparedPermanentOf(state, obj, seat) !== null
      ? 'exile'
      : null;
  }
  if (onlyCastFromGraveyard(state, obj, faceIndex)) return null;
  // CR 601.2, 305.1 (D-187): a card in exile that another player owns may be cast by a player an effect let ("You may look at and play those cards"),
  // and an Adventure the player cast from a card they do not own is theirs to cast from exile (CR 715.3d: its controller exiles it, and that player may
  // play it).
  const theirs =
    obj.zone === 'exile' &&
    (obj.adventureBy === seat ||
      mayPlayFromExile(state, seat, obj) ||
      // Lorehold group 2 (CR 118.9): "You may cast that card this turn without paying its mana cost".
      mayPlayFromExile(state, seat, obj, false, true) ||
      // Nashi (CR 118.9): "pay life equal to its mana value rather than paying its mana cost".
      mayPlayFromExile(state, seat, obj, false, false, true) ||
      freeCastSlots(state, seat, obj, faceIndex).length > 0);
  // Issue 159: or a card of another player's graveyard that an effect named ("You may cast target creature card in a graveyard this turn").
  // Whispersteel Dagger (CR 601.2): or a card of the graveyard of the player an event was about, which a permission for the spells it describes covers.
  const fromTheirGraveyard =
    obj.zone === 'graveyard' &&
    (grantedFromAnyGraveyard(state, seat, obj) ||
      graveyardSpellGrants(state, seat, obj).length > 0);
  // CR 404.1 (Coram): or a card put into the graveyard of another player from a library this turn, which a permanent lets its controller cast.
  const fromLibraryGraveyard =
    obj.zone === 'graveyard' &&
    alternative === undefined &&
    graveyardPlayPermission(state, seat, obj, false) !== null;
  if (obj.owner !== seat && !theirs && !fromTheirGraveyard && !fromLibraryGraveyard) return null;
  // CR 715.3d (D-187): an Adventure its caster did not own is on an adventure for that caster only, not for its owner.
  if (obj.zone === 'exile' && obj.adventureBy !== undefined && obj.adventureBy !== seat)
    return null;
  // CR 702.127a (Aftermath): a half with Aftermath is cast from a graveyard and from no other zone, paying its own mana cost (it takes no alternative cost); the other half of the
  // card is cast as any split half is.
  if (obj.card !== null && hasAftermath(definitionOf(state, obj.card).faces[faceIndex] ?? null)) {
    return alternative === undefined && obj.zone === 'graveyard' && obj.owner === seat
      ? 'graveyard'
      : null;
  }
  // CR 702.81a (Retrace, D-667): a card with retrace in its owner's graveyard is cast from there, paying its mana cost and discarding a land card.
  if (alternative === 'retrace') {
    if (obj.zone !== 'graveyard' || obj.card === null || faceIndex !== 0) return null;
    const retrace = faceOf(state, obj)?.abilities.some(
      (a) => a.kind === 'keyword' && a.keyword.kind === 'retrace',
    );
    return retrace === true || hasGrantedRetrace(state, obj) ? 'graveyard' : null;
  }
  // CR 702.133a (Jump-start): a card with jump-start in its owner's graveyard is cast from there, paying its mana cost and discarding a card.
  if (alternative === 'jumpStart') {
    if (obj.zone !== 'graveyard' || obj.card === null || faceIndex !== 0) return null;
    const face = faceOf(state, obj);
    const jumpStart = face?.abilities.some(
      (a) => a.kind === 'keyword' && a.keyword.kind === 'jumpStart',
    );
    // Filigree Racer (CR 702.133a, 611.2a): or jump-start an effect gave this instant or sorcery card until end of turn (rules/jump-start-grant.ts).
    const granted =
      (face?.types.includes('instant') === true || face?.types.includes('sorcery') === true) &&
      hasGrantedJumpStart(state, seat, obj);
    return jumpStart === true || granted ? 'graveyard' : null;
  }
  if (alternative === 'flashback') {
    if (obj.zone !== 'graveyard' || obj.card === null || faceIndex !== 0) return null;
    const face = faceOf(state, obj);
    const spell = face?.types.includes('instant') || face?.types.includes('sorcery');
    if (spell !== true) return null;
    // CR 702.34a: printed flashback, or flashback with the cost equal to the mana cost that an effect or a permanent gave the card (rules/flashback-grant.ts).
    if (flashbackCostOf(face) !== null) return 'graveyard';
    return manaCostAsFlashbackCost(face) !== null && hasGrantedFlashback(state, seat, obj)
      ? 'graveyard'
      : null;
  }
  if (alternative === 'escape') {
    if (obj.zone !== 'graveyard' || obj.card === null) return null;
    // CR 702.138a: a printed escape cost, or the one an effect gave the card until end of turn (rules/escape-grant.ts).
    if (faceIndex === 0)
      return escapeOf(state, obj, faceOf(state, obj)) === null ? null : 'graveyard';
    // CR 709.3: the other half of a split card a permanent gives escape (`grantKeywordFromManaCost`): that half is cast for its own mana cost.
    return staticEscapeOf(state, asFace(obj, faceIndex)) === null ? null : 'graveyard';
  }
  // CR 702.152a, 601.2a: "You may cast this card from your graveyard using its blitz ability": a blitz cast from a graveyard, when the card says so and its condition holds (it is cast
  // from the hand otherwise, below).
  if (alternative === 'blitz' && obj.zone === 'graveyard') {
    if (obj.card === null || faceIndex !== 0 || obj.owner !== seat) return null;
    const face = faceOf(state, obj);
    return mayCastBlitzFromGraveyard(face) &&
      face?.abilities.some(
        (a) =>
          a.kind === 'static' &&
          a.static.kind === 'castFromGraveyard' &&
          a.static.using === 'blitz' &&
          (a.condition === undefined ||
            evaluateCondition(state, a.condition, { controller: seat, source: obj.id })),
      ) === true
      ? 'graveyard'
      : null;
  }
  // Issue 159: a card with a `sacrificeFromGraveyard` cost is cast from its owner's graveyard only.
  if (alternative === 'sacrificeFromGraveyard') {
    if (obj.zone !== 'graveyard' || obj.card === null || faceIndex !== 0) return null;
    return alternativeOf(faceOf(state, obj), 'sacrificeFromGraveyard') === null
      ? null
      : 'graveyard';
  }
  // CR 702.146a (Disturb; rules text unchecked): the back face of a transforming card whose front face lists the disturb cost is cast from its owner's graveyard, and from no other zone.
  if (alternative === 'disturb') {
    if (obj.zone !== 'graveyard' || obj.card === null || faceIndex !== 1) return null;
    const def = definitionOf(state, obj.card);
    return def.layout === 'transform' && alternativeOf(def.faces[0] ?? null, 'disturb') !== null
      ? 'graveyard'
      : null;
  }
  // CR 702.180a (Harmonize): cast from the owner's graveyard, an instant or a sorcery card whose front face lists the harmonize cost.
  if (alternative === 'harmonize') {
    if (obj.zone !== 'graveyard' || obj.card === null || faceIndex !== 0) return null;
    const face = faceOf(state, obj);
    const spell = face?.types.includes('instant') || face?.types.includes('sorcery');
    return spell === true && alternativeOf(face, 'harmonize') !== null ? 'graveyard' : null;
  }
  // CR 702.35a, 702.94a (D-128, D-274): a card is cast for its madness or miracle cost only as that ability resolves
  // (`castExiled`); it is never cast that way from a hand, so `canCast` and the option lists never offer it.
  if (alternative === 'madness' || alternative === 'miracle') return null;
  // CR 702.185a: "You may cast this card from your hand by paying [warp cost]": from no other zone (not the command zone, a graveyard or exile).
  if (alternative === 'warp') return obj.zone === 'hand' && obj.owner === seat ? 'hand' : null;
  // CR 701.65a: an airbent card is cast from exile, by its owner.
  if (alternative === 'airbend') return airbendPermitted(state, seat, obj) ? 'exile' : null;
  // CR 702.143a (D-128): a foretold card is cast from exile, after the turn it was foretold has ended, for its
  // foretell cost.
  if (alternative === 'foretell') {
    if (obj.zone !== 'exile' || obj.foretoldTurn === undefined || faceIndex !== 0) return null;
    if (state.turn.number <= obj.foretoldTurn) return null;
    return foretellCostFor(faceOf(state, obj), obj) === null ? null : 'exile';
  }
  // CR 118.9, 601.2a (Eye of Duskmantle): a spell cast from the graveyard by paying life equal to its mana value rather than its mana cost, which the permission of a permanent says.
  if (alternative === 'lifeForMana' && obj.zone === 'graveyard') {
    return faceIndex === 0 &&
      graveyardPlayPermission(state, seat, obj, false, undefined, true) !== null
      ? 'graveyard'
      : null;
  }
  // CR 118.9, 601.2b: with "you may play lands and cast spells from your graveyard", the alternative cost the card has is paid as it would be from the hand (overload, evoke, its own "without paying").
  if (
    obj.zone === 'graveyard' &&
    alternative !== undefined &&
    obj.card !== null &&
    alternative !== 'energyGrant' &&
    alternative !== 'manaGrant' &&
    definitionOf(state, obj.card).faces[faceIndex]?.alternativeCosts?.some(
      (a) => a.kind === alternative,
    ) === true &&
    wholeCardGranted(state, seat, obj)
  ) {
    return 'graveyard';
  }
  // The other alternatives are never cast from a graveyard (D-121); an Adventure card is cast from exile.
  if (obj.zone === 'exile' && obj.onAdventure === true) return faceIndex === 0 ? 'exile' : null;
  // CR 113.6b (D-133): "You may cast this card from your graveyard [as long as ...]": the card's own static ability.
  if (obj.zone === 'graveyard') {
    // CR 715.3 (Hildibrand Manderville): "cast it from your graveyard as an Adventure": the Adventure half (face 1) only, paying its mana cost.
    if (
      faceIndex === 1 &&
      alternative === undefined &&
      mayCastAdventureFromGraveyard(state, seat, obj)
    ) {
      return 'graveyard';
    }
    // D-232: or a permanent's "Once during each of your turns, you may cast an artifact spell from your graveyard".
    // CR 118.9, 601.2b: an alternative cost a permanent gives to the spells its controller casts (`grantEnergyAlternative`, Rooftop Storm's {0}) applies to a spell cast with that permission too.
    // Fist of Suns (CR 118.9a): not with a permission whose own cost is an alternative cost ("cast this card from your graveyard by paying ...").
    return (alternative === undefined ||
      alternative === 'energyGrant' ||
      (alternative === 'manaGrant' && graveyardCostOf(faceOf(state, obj)) === null)) &&
      (faceIndex === 0 || wholeCardGranted(state, seat, obj)) &&
      (mayCastFromGraveyard(state, seat, obj) ||
        graveyardPlayPermission(state, seat, obj, false) !== null)
      ? 'graveyard'
      : null;
  }
  // CR 601.3 (D-151): "You may cast creature spells with power 4 or greater from the top of your library".
  if (obj.zone === 'library') {
    // CR 118.9, 601.2a (`castOnceEachTurn`): "you may cast a spell from ... the top of your library without paying its mana cost", any castable face of the card.
    if (alternative === 'free' || alternative === 'lifeForMana') {
      return onceCastUse(state, seat, obj, faceIndex, alternative) !== null ? 'library' : null;
    }
    return (alternative === undefined || alternative === 'manaGrant') &&
      faceIndex === 0 &&
      libraryCastPermission(state, seat, obj) !== null
      ? 'library'
      : null;
  }
  // D-151: "You may play that card this turn": a card in exile with such a permission is cast as though it were in the hand.
  if (obj.zone === 'exile') {
    // Lorehold group 2 (CR 118.9): a permission to cast without paying the mana cost is the alternative cost `free`, and only that.
    // CR 601.2, 118.9 (`mayCastEachType`): "you may cast a spell of that type from among the exiled cards without paying its mana cost", at the timing of its type.
    if (alternative === 'free') {
      return mayPlayFromExile(state, seat, obj, false, true) ||
        freeCastSlots(state, seat, obj, faceIndex).length > 0 ||
        // CR 702.170d: a plotted card is cast from exile without paying its mana cost.
        mayCastPlotted(state, seat, obj) ||
        // Dracogenesis (CR 118.9): a permission with no limit for a card the seat may cast from exile.
        onceCastUse(state, seat, obj, faceIndex, 'free') !== null
        ? 'exile'
        : null;
    }
    // Nashi (CR 118.9): the alternative cost `lifeForMana` of a permission to cast the card by paying life equal to its mana value.
    if (alternative === 'lifeForMana') {
      return mayPlayFromExile(state, seat, obj, false, false, true) ? 'exile' : null;
    }
    // Tlincalli Hunter: the alternative cost a permanent gives for spells cast from exile is paid instead of the mana cost of a card the player may cast from exile.
    return (alternative === undefined ||
      alternative === 'energyGrant' ||
      alternative === 'manaGrant') &&
      (mayPlayFromExile(state, seat, obj, false, false, false, faceIndex) ||
        // CR 113.6b (Squee, the Immortal): the card's own permission to be cast from exile.
        ((alternative === undefined || alternative === 'manaGrant') &&
          mayCastFromExileByOwnAbility(state, seat, obj)))
      ? 'exile'
      : null;
  }
  if (obj.zone === 'hand') return 'hand';
  // A card in the command zone is one card, never a melded permanent (D-277).
  if (obj.zone === 'command' && isCommanderCardId(state, obj.card)) {
    return 'command';
  }
  return null;
}

/**
 * Every slot can be filled with at least its minimum number of legal targets (CR 601.2c); a modal spell
 * needs one legal choice of modes (CR 700.2a), its modes' targets being looked at as the modes are chosen.
 */
export function targetsPossible(
  state: GameState,
  seat: SeatId,
  obj: GameObject,
  overloaded = false,
  /** D-181: the spell would be cast kicked (the slots that depend on the kicker). */
  kicked = obj.stack?.kicked === true,
  /** CR 702.103b: the spell would be cast for its bestow cost (it needs a creature to target). */
  bestowed = obj.stack?.alt === 'bestow',
  /** CR 702.140a: the spell would be cast for its mutate cost (it needs a non-Human creature with the same owner to target). */
  mutating = obj.stack?.alt === 'mutate',
  /** CR 702.113b: the spell would be cast for its awaken cost (it needs a land its caster controls to target). */
  awakened = obj.stack?.alt === 'awaken',
  /** CR 702.148a: the spell would be cast for its cleave cost (its targets are those of the text without the bracketed words). */
  cleaved = obj.stack?.alt === 'cleave',
): boolean {
  // CR 702.96b: an overloaded spell needs no target (the "each" of its text affects what matches).
  if (overloaded) return true;
  const ctx = { controller: seat, source: obj.id };
  const face = faceOf(state, obj, cleaved);
  const modal = modalOfSpellText(face?.spell);
  if (modal !== null && legalModeSets(state, modal, ctx).length === 0) return false;
  const giftBranches =
    obj.stack == null &&
    hasGift(face) &&
    (face?.spell?.targets ?? []).some((spec) => spec.ifGiftPromised !== undefined)
      ? [false, true]
      : [obj.stack?.giftTo !== undefined];
  return giftBranches.some((giftPromised) => {
    const specs = targetSpecsOf(
      state,
      obj,
      false,
      kicked,
      giftPromised,
      bestowed,
      mutating,
      awakened,
      cleaved,
    );
    return (
      specs.every((spec) => slotCanBeFilled(state, spec, ctx)) &&
      sameControllerFillable(state, specs, ctx) &&
      // CR 115.3, 601.2c (issue 638): "another target": the slots that must differ are filled together, not each on its own.
      differentTargetsFillable(specs, (spec) => legalTargets(state, spec, ctx))
    );
  });
}

/**
 * Whether the face has a target slot that depends on the kicker (`TargetSpec.ifKicked`, `unlessKicked`, D-181): then the spell can be cast
 * kicked or not, and what it needs (a target, mana) is looked at for each way.
 */
export function hasKickedTargets(face: CardFace | null): boolean {
  return (face?.spell?.targets ?? []).some((t) => t.ifKicked === true || t.unlessKicked === true);
}

/**
 * CR 702.137a, 119.3: whether a player that is still in the game and is an opponent of `seat` lost life this
 * turn (damage, a life-loss effect or life paid, all counted by `loseLifeBy`). The life lost by `seat` and by
 * players who left the game does not count (D-124).
 */
/**
 * CR 702.173a (Freerunning, Petty Larceny): whether `seat` dealt combat damage to a player this turn with an Assassin or a commander: a creature `seat` controlled as it dealt the damage
 * (`TurnLog.combatDamaged`, kept as the damage is dealt, so every damage step counts and a creature that has left still does) that had the Assassin creature type or was one of its owner's
 * commanders (read from the object as it last was when it has left the battlefield).
 */
export function dealtCombatDamageWithAssassinOrCommander(state: GameState, seat: SeatId): boolean {
  return state.turnLog.combatDamaged.some((hit) => {
    if (hit.controller !== seat) return false;
    if (hit.subtypes.includes('Assassin')) return true;
    const source = state.objects[hit.source] ?? state.lki[hit.source]?.object;
    return source !== undefined && isCommanderObject(state, source);
  });
}

/**
 * CR 702.76a (Prowl, Enigma Thief; rule number not checked against the rules text): whether `seat` dealt combat damage to a player this turn with a creature that shares a creature type with
 * the spell (`TurnLog.combatDamaged`, kept as the damage is dealt, so a creature that has left, changed controller or lost the type still counts: the log has the types it had). A changeling
 * has every creature type as the layers derive it, so it matches on both sides. `spell` is the spell as it would be cast (its creature types, with a Kindred type too).
 */
export function dealtCombatDamageSharingType(
  state: GameState,
  seat: SeatId,
  spell: GameObject,
): boolean {
  const spellTypes = derive(state, spell).subtypes.filter((s) => CREATURE_TYPES.includes(s));
  if (spellTypes.length === 0) return false;
  return state.turnLog.combatDamaged.some(
    (hit) =>
      hit.controller === seat &&
      hit.types.includes('creature') &&
      hit.subtypes.some((s) => spellTypes.some((t) => sameCreatureType(s, t))),
  );
}

export function opponentLostLifeThisTurn(state: GameState, seat: SeatId): boolean {
  return opponentsOf(state, seat).some((id) => getSeat(state, id).lifeLostThisTurn > 0);
}

/**
 * CR 118.9, 903.3d: whether the card's alternative cost of `kind` (`free`: "You may cast this spell
 * without paying its mana cost", usually "If you control a commander, ..."; a named one, D-121) can be
 * used for `face` now: the face lists it and its condition holds for the player casting it.
 */
export function alternativeCostAllowed(
  state: GameState,
  seat: SeatId,
  obj: GameObject,
  face: number,
  kind: AlternativeCost['kind'],
): boolean {
  if (obj.card === null) return false;
  // Lorehold group 2 (CR 118.9): a card in exile the effect lets its controller cast without paying its mana cost: the card lists no alternative cost for it.
  if (kind === 'free' && obj.zone === 'exile' && mayPlayFromExile(state, seat, obj, false, true)) {
    return true;
  }
  // CR 702.170d: a plotted card in exile is cast without paying its mana cost, though its face lists no alternative cost.
  if (kind === 'free' && mayCastPlotted(state, seat, obj)) return true;
  // CR 118.9, 611.2a (`mayCastHandFree`, Yusri): "You may cast spells from your hand this turn without paying their mana costs".
  if (kind === 'free' && obj.zone === 'hand' && mayCastHandFree(state, seat)) return true;
  // CR 118.9, 611.2a (World War Hulk): "The next red or green creature spell you cast this turn can be cast without paying its mana cost", from the hand or the command zone.
  if (
    kind === 'free' &&
    (obj.zone === 'hand' || obj.zone === 'command') &&
    nextSpellFree(state, seat, castAs(obj, seat, face, 'free'))
  ) {
    return true;
  }
  // CR 702.146a (Disturb): the disturb cost is printed on the front face, and the face that is cast is the back face.
  const alt = definitionOf(state, obj.card).faces[
    kind === 'disturb' ? 0 : face
  ]?.alternativeCosts?.find((a) => a.kind === kind);
  // CR 702.138a: an escape cost the face lists, or the one an effect gave the card until end of turn (`gainEscape`, rules/escape-grant.ts).
  if (alt === undefined) {
    // CR 702.74a, 118.9: an evoke cost a static ability gives a spell as it is cast from the hand (`grantAlternativeCostToSpells`, rules/alt-cost-grant.ts).
    if (kind === 'evoke')
      return grantedEvokeOf(state, seat, castAs(obj, seat, face), obj.zone) !== null;
    // CR 702.152a, 118.9: a blitz cost a static ability gives a spell as it is cast from the hand or the command zone (rules/alt-cost-grant.ts).
    if (kind === 'blitz')
      return grantedBlitzOf(state, seat, castAs(obj, seat, face), obj.zone) !== null;
    // CR 702.143d: a foretell cost an effect gave the card as it became foretold (`GameObject.foretellGrant`).
    if (kind === 'foretell') return obj.foretellGrant !== undefined;
    return (
      kind === 'escape' && grantedEscapeOf(state, face === 0 ? obj : asFace(obj, face)) !== null
    );
  }
  // CR 702.96a: the text change of an overload cost is one the engine must be able to make.
  if (
    kind === 'overload' &&
    overloadedText(definitionOf(state, obj.card).faces[face]?.spell) === null
  ) {
    return false;
  }
  // CR 702.137a: "if an opponent lost life this turn", read as the spell is cast (601.2b), for the one casting it.
  if (kind === 'spectacle' && !opponentLostLifeThisTurn(state, seat)) return false;
  // CR 702.173a (Freerunning): "if you dealt combat damage to a player this turn with an Assassin or commander", read as the spell is cast, for the one casting it.
  if (kind === 'freerunning' && !dealtCombatDamageWithAssassinOrCommander(state, seat))
    return false;
  // CR 702.76a (Prowl): "if you dealt combat damage to a player this turn with a creature of a type the spell has", read as the spell is cast, for the one casting it.
  if (kind === 'prowl' && !dealtCombatDamageSharingType(state, seat, castAs(obj, seat, face)))
    return false;
  return (
    alt.condition === undefined ||
    evaluateCondition(state, alt.condition, { controller: seat, source: obj.id })
  );
}

/**
 * CR 118.9a, 601.2b (`castOnceEachTurn`): the permanent whose once-a-turn permission a cast of the card `obj` as `face` for `alternative` would use, or null: no permanent gives that
 * spell the alternative cost now, or the cast is allowed another way and uses no permission (the card's own "without paying its mana cost", an effect "rather than pay the mana cost of
 * the next spell you cast this turn").
 */
export function onceCastUse(
  state: GameState,
  seat: SeatId,
  obj: GameObject,
  face: number,
  alternative: CastAlternative | undefined,
): ObjectId | null {
  if (alternative !== 'free' && alternative !== 'lifeForMana') return null;
  if (onceCastSources(state).length === 0 && !anyLibraryTopGrant(state)) return null;
  if (
    obj.zone !== 'hand' &&
    obj.zone !== 'command' &&
    obj.zone !== 'library' &&
    obj.zone !== 'exile'
  ) {
    return null;
  }
  if (obj.prepareOf !== undefined) return null;
  if (obj.zone !== 'library') {
    if (alternative === 'lifeForMana' && mayPayLifeForMana(state, seat)) return null;
    if (alternative === 'free' && alternativeCostAllowed(state, seat, obj, face, 'free')) {
      return null;
    }
  }
  return onceCastGrant(
    state,
    seat,
    obj,
    castAs(obj, seat, face, alternative),
    alternative,
    obj.zone === 'exile'
      ? mayPlayFromExile(state, seat, obj)
      : face === 0 && libraryCastPermission(state, seat, obj) !== null,
  );
}

/**
 * Whether the seat may cast the card `obj` as `face` now (CR 601.2). Only that face is evaluated
 * (CR 709.3a, 712.11c, 715.3a), so it is looked at as the spell it would be on the stack: its own
 * types for the timing, its own targets and its total cost (rules/cast-cost.ts): the mana cost or
 * the alternative cost, plus commander tax and additional costs, minus reductions, all of which the
 * seat must be able to pay (CR 118.3, 601.2h). Kicker is not part of this: the kicked total is
 * asked about only when it can be paid (`beginCast`).
 */
export function canCast(
  state: GameState,
  seat: SeatId,
  obj: GameObject,
  alternative?: CastAlternative,
  face = 0,
  /** CR 702.102a (Fuse): both halves of the split card are cast as one spell, from the hand and for the mana costs together. */
  fused = false,
): boolean {
  if (fused && !mayCastFused(state, seat, obj, alternative, face)) return false;
  // CR 722.3c (D-214): the copy of a prepare spell in exile is cast as the spell it is (its own face), not as a card.
  const castCard = obj.prepareOf === undefined ? obj.card : (obj.copyOf ?? null);
  if (
    castCard === null ||
    (obj.prepareOf === undefined &&
      !castableFaces(definitionOf(state, castCard)).includes(face) &&
      // CR 702.146a (Disturb): the back face of a transforming card is cast from the graveyard for the disturb cost, and only that way.
      !(
        alternative === 'disturb' &&
        face === 1 &&
        definitionOf(state, castCard).layout === 'transform'
      ))
  ) {
    return false;
  }
  // CR 702.61a: no spell is cast while a spell with split second is on the stack.
  if (splitSecondOnStack(state)) return false;
  const zone = castZone(state, seat, obj, alternative, face);
  if (zone === null) return false;
  // Free and the named alternatives (overload, ...) are listed on the face, with a condition (D-121).
  // `mayCastEachType`: a card in exile is cast for free by the permission of an effect, not because its face lists the alternative cost.
  const byPermission =
    alternative === 'free' &&
    obj.zone === 'exile' &&
    obj.onAdventure !== true &&
    obj.prepareOf === undefined &&
    (freeCastSlots(state, seat, obj, face).length > 0 || mayCastPlotted(state, seat, obj));
  // CR 118.9 (`castOnceEachTurn`): or a permanent's "once during each of your turns, you may cast a spell ... without paying its mana cost" / "by paying life equal to its mana value".
  const once = onceCastUse(state, seat, obj, face, alternative);
  if (
    (alternative === 'free' || isNamedAlternative(alternative)) &&
    !byPermission &&
    once === null &&
    !alternativeCostAllowed(state, seat, obj, face, alternative)
  ) {
    return false;
  }
  // CR 118.9: "Rather than pay the mana cost of the next spell you cast this turn, you may pay life": only while an effect grants it.
  // CR 118.9 (Eye of Duskmantle): or a permanent's permission to cast a card of the graveyard for life (`castZone` has checked it).
  if (
    alternative === 'lifeForMana' &&
    once === null &&
    !mayPayLifeForMana(state, seat) &&
    !(zone === 'graveyard' && obj.zone === 'graveyard') &&
    // Nashi: a card in exile a permission lets the seat cast by paying life.
    !(obj.zone === 'exile' && mayPlayFromExile(state, seat, obj, false, false, true))
  ) {
    return false;
  }
  // CR 118.9, 107.14 (issue 105, Nissa): only while a permanent of the caster gives it for this spell.
  if (
    alternative === 'energyGrant' &&
    grantedEnergyOf(state, seat, castAs(obj, seat, face, alternative), obj.zone) === null
  ) {
    return false;
  }
  // CR 118.9 (Fist of Suns): only while a permanent of the caster gives it for this spell.
  if (
    alternative === 'manaGrant' &&
    grantedManaOf(state, seat, castAs(obj, seat, face, alternative), obj.zone) === null
  ) {
    return false;
  }
  const spell = castAs(obj, seat, face, alternative, fused);
  const types = derive(state, spell).types;
  if (types.includes('land')) return false;
  // CR 101.2 (D-149): "You can't cast ~ during your first, second, or third turns of the game".
  if (castForbiddenByOwnAbility(state, seat, spell)) return false;
  // CR 101.2, 307.1 (Teferi, Time Raveler): flash and every other permission to cast sooner lose to "only any time they could cast a sorcery".
  if (!hasSorceryTiming(state, seat) && castHeldToSorceryTiming(state, seat)) return false;
  // CR 101.2 (D-179): "Your opponents can't cast spells during your turn"; (D-282) "... with mana value 3 or less", read with the least X the spell can be cast with.
  // CR 107.3b: a spell cast with a `castOnceEachTurn` permission has X 0, as one cast without paying its mana cost.
  const withX = hasX(spellXCostOf(state, spell, once === null ? alternative : 'free'));
  const leastAllowed = leastAllowedX(state, seat, spell, withX);
  if (leastAllowed === null) return false;
  // CR 601.3, 202.3e (Glarb, Calamity's Augur): a spell cast from the top of the library with a permission of its mana value has the least X that makes it one the permission names.
  const least =
    withX && alternative === undefined && obj.zone === 'library' && once === null
      ? leastLibraryX(state, seat, obj, leastAllowed)
      : leastAllowed;
  if (least === null) return false;
  // Sneak (rulings of Donatello's Technique): only in the declare blockers step of the caster's turn, whatever the spell's types, and only with an unblocked attacker to return.
  const timing =
    alternative === 'sneak'
      ? { allowed: sneakTimingAllows(state, seat), onlyIf: null }
      : castTiming(
          state,
          seat,
          spell,
          alternative === undefined && obj.zone === 'library' ? obj : null,
        );
  if (!timing.allowed) return false;
  if (alternative === 'sneak' && sneakCandidates(state, seat, obj.id).length === 0) return false;
  // CR 118.3, 601.2h (Daze, web-slinging): a cost that returns a permanent can be paid only with one to return.
  if (alternative === 'returnPermanents' || alternative === 'webSlinging') {
    const back = returnFilterOfAlternative(faceOf(state, obj), alternative);
    if (back !== null && controlledCandidates(state, seat, obj.id, back).length === 0) return false;
  }
  // CR 702.196 (Beam me up), 601.2h: a flashback cost that returns a permanent can be paid only with one to return.
  if (alternative === 'flashback') {
    const back = flashbackCostOf(faceOf(state, obj))?.find((c) => c.kind === 'returnToHand');
    if (
      back?.kind === 'returnToHand' &&
      !('kind' in back.what) &&
      controlledCandidates(state, seat, obj.id, back.what).length === 0
    ) {
      return false;
    }
  }
  // CR 702.138a, 601.2h (Lunar Hatchling): an escape cost that exiles a permanent can be paid only with one to exile.
  if (alternative === 'escape') {
    const printed = alternativeOf(faceOf(state, obj), 'escape')?.exilePermanent;
    if (printed !== undefined && controlledCandidates(state, seat, obj.id, printed).length === 0) {
      return false;
    }
  }
  // CR 702.170d: a plotted card is cast during its owner's main phase while the stack is empty, whatever its types (flash does not change that), unless another permission lets it
  // be cast now.
  if (
    alternative === 'free' &&
    mayCastPlotted(state, seat, obj) &&
    !mayPlayFromExile(state, seat, obj, false, true) &&
    freeCastSlots(state, seat, obj, face).length === 0 &&
    !hasSorceryTiming(state, seat)
  ) {
    return false;
  }
  // CR 702.33g, 601.2c (D-181): a spell whose targets depend on the kicker can be cast either way; it is castable if one way has its targets and its cost.
  const kickedWays = hasKickedTargets(faceOf(state, spell)) ? [false, true] : [false];
  const payments = modePayments(state, seat, spell);
  // CR 601.2b, 601.2f: the least X, or for "X target creatures" with a discount by the target any X that can be paid for.
  const readsTargets =
    timing.onlyIf !== null || costReadsTargets(state, seat, spell, faceOf(state, spell));
  const withSomeX = (canPay: (x: number) => boolean): boolean => {
    const ctx = { controller: seat, source: obj.id };
    const xs = payableXs(state, targetSpecsOf(state, spell), ctx, readsTargets, least, canPay);
    return xs === null ? canPay(least) : xs.next().done !== true;
  };
  return kickedWays.some(
    (kicked) =>
      // The cost is asked first: it is the cheaper check when the seat has no mana, and both are pure.
      payments.some((modes) =>
        withSomeX((x) => {
          const request = {
            seat,
            spell,
            zone,
            alternative,
            kicked,
            excluded: obj.id,
            x,
            // CR 601.3d: cast now only with a target that meets the condition of its own flash.
            ...(timing.onlyIf === null ? {} : { flashIf: timing.onlyIf }),
            // CR 702.120a (D-145): a modal spell with escalate needs at least the mana for the fewest modes it must choose; with modes that have a cost (D-433) the set chosen.
            ...modes,
          } as const;
          // CR 702.180a (Harmonize): paid with no creature tapped, or with one tapped (which then pays no mana).
          if (alternative === 'harmonize') {
            return harmonizeWays(state, seat).some((tapped) =>
              canPayRequest(tapped.state, seat, spell, { ...request, harmonizeTap: tapped.tap }),
            );
          }
          // CR 702.119a (Emerge): paid by sacrificing one of the creatures, whose mana value is taken off the cost (it may still pay mana before it is sacrificed).
          if (alternative === 'sacrificePermanents' && emergeOf(faceOf(state, spell)) !== null) {
            return emergeCandidates(state, seat, obj.id, faceOf(state, spell)).some((id) =>
              canPayRequest(state, seat, spell, { ...request, emergeSacrifice: id }),
            );
          }
          // CR 702.48a (Offering): or by sacrificing a permanent of the quality, whose mana cost is taken off the total; when nothing else lets the spell be cast now, only that way.
          if (alternative === undefined && offeringOf(faceOf(state, spell)) !== null) {
            const ways = offeringCandidates(state, seat, obj.id, faceOf(state, spell)).some((id) =>
              canPayRequest(state, seat, spell, { ...request, offeringSacrifice: id }),
            );
            return (
              ways ||
              (!offeringRequired(state, seat, spell) && canPayRequest(state, seat, spell, request))
            );
          }
          return canPayRequest(state, seat, spell, request);
        }),
      ) &&
      targetsPossible(
        state,
        seat,
        spell,
        alternative === 'overload',
        kicked,
        alternative === 'bestow',
        alternative === 'mutate',
        alternative === 'awaken',
        alternative === 'cleave',
      ),
  );
}

/**
 * CR 702.102a (Fuse): a split card with Fuse in its owner's hand is cast as both halves at once, paying no alternative cost; it has no face of its own (`face` 0) and is not an Aftermath or
 * prepare spell.
 */
function mayCastFused(
  state: GameState,
  seat: SeatId,
  obj: GameObject,
  alternative: CastAlternative | undefined,
  face: number,
): boolean {
  return (
    face === 0 &&
    alternative === undefined &&
    obj.zone === 'hand' &&
    obj.owner === seat &&
    obj.card !== null &&
    obj.prepareOf === undefined &&
    hasFuse(definitionOf(state, obj.card))
  );
}

/**
 * What a spell's modes add to its cost, for the check that it can be cast at all (CR 601.2f, 700.2h): one request for each way of choosing the modes. A spell that is not modal
 * has none to add; one whose modes have no cost of their own needs the mana of the fewest modes it must choose (escalate, CR 702.120a, D-145); one with modes that cost something
 * (Tiered, D-433) can be cast if some legal choice of modes can be paid, whatever it costs.
 */
function modePayments(
  state: GameState,
  seat: SeatId,
  spell: GameObject,
): readonly { readonly modes: number; readonly modeSet?: readonly number[] }[] {
  const face = faceOf(state, spell);
  const modal = modalOfSpellText(face?.spell);
  if (modal === null) return [{ modes: 0 }];
  if (!hasModeCosts(face)) return [{ modes: modal.choose.min }];
  return legalModeSets(state, modal, { controller: seat, source: spell.id }).map((set) => ({
    modes: set.length,
    modeSet: set,
  }));
}

/**
 * CR 608.2g, 702.85a (D-120): whether `seat` may cast the card `obj`, in exile, as the effect of the ability it is
 * resolving allows, without paying its mana cost: its front face, which is not a land, has a legal target for each
 * of its targets, and has additional costs that can be paid. No timing restriction applies (CR 608.2g: the player
 * does not receive priority, and the spell is not cast at the time its type allows), and the card needs no
 * alternative cost of its own: the free cast is the effect's. With `madness` or `miracle` the cost is the card's own.
 */
export function canCastDuringResolution(
  state: GameState,
  seat: SeatId,
  obj: GameObject,
  /**
   * `madness` (CR 702.35a, D-128): the card is cast for its madness cost as its ability resolves, so that cost has to be
   * payable (the card lists one); otherwise it is the free cast of Cascade and Suspend. `miracle` (CR 702.94a, D-274): the same
   * with the miracle cost, for a card that is in the hand (its X, when it has one, is announced in the cast). `normal` (D-350): the card, in a graveyard, is cast
   * paying its mana cost (an effect named it).
   */
  alternative: 'free' | 'freeGraveyard' | 'normal' | 'madness' | 'miracle' = 'free',
  /** D-351 (CR 609.4b): mana of any type can be spent to cast the spell (`normal` only): the cost is read that way. */
  anyManaType = false,
  /** CR 118.9 (Blue Mage's Cane): the mana paid rather than the mana cost of a `free` cast, which has to be payable. */
  payInstead?: readonly Cost[],
  /** CR 608.2g, 402.3 (Silent-Blade Oni, Extract Brain): the card is in a hand, whoever's it is: an effect named it and the caster looked at it (`castFree.fromHand`). */
  fromAnyHand = false,
  /** CR 709.3: the half of a split card that is cast, for a miracle a permanent gave it (`grantKeywordFromManaCost`); the front face for every other cast. */
  face = 0,
): boolean {
  // D-654 (CR 707.12): the copy of a card an effect made in exile is cast as the effect resolves, like the card itself.
  if (obj.card === null && obj.cardCopy !== true) return false;
  if (onlyCastFromGraveyard(state, obj, face)) return false;
  if (alternative === 'normal' || alternative === 'freeGraveyard') {
    // D-350 (CR 608.2g, 601.2): "you may cast target instant or sorcery card from a graveyard", paying its mana cost: the card is in a graveyard, whoever's it is (the
    // effect names it); the spell is cast from there and its owner stays the card's owner. Summon: Esper Valigarmanda (`castFree.paying`): or a card in exile, as the effect names it.
    if (obj.zone !== 'graveyard' && !(alternative === 'normal' && obj.zone === 'exile')) {
      return false;
    }
  } else if (
    obj.zone !== 'exile' &&
    obj.zone !== 'hand' &&
    obj.zone !== 'library' &&
    // Geode Golem (CR 903.8, 608.2g, 118.9): "cast your commander from the command zone without paying its mana cost": the commander its owner designated, cast as the effect resolves.
    !(obj.zone === 'command' && alternative === 'free' && isCommanderCardId(state, obj.card))
  ) {
    // D-145: a card in the hand is cast this way as well ("You may cast a spell with mana value 5 or less from your hand without paying
    // its mana cost"); Cascade, Suspend and Madness cast cards from exile; "reveal the top card of your library. You may cast it" (`revealTopCast`)
    // casts the card from the library.
    return false;
  }
  // CR 608.2g: a card in a library is cast by the player whose library it is, as the effect that revealed it says (`revealTopCast`).
  if (obj.zone === 'library' && (obj.owner !== seat || alternative !== 'free')) return false;
  // D-149 (CR 702.75a, 608.2g): a card in exile is cast by the player the effect names, whoever owns it (see `canPlayLandByEffect`); a card in a
  // hand is the player's own.
  // CR 608.2g: a card of a library is cast from among the cards its owner looked at ("look at the top seven cards ... you may cast a spell from among them").
  if (
    (obj.zone === 'hand' || obj.zone === 'library' || obj.zone === 'command') &&
    obj.owner !== seat
  ) {
    if (!(fromAnyHand && obj.zone === 'hand')) return false;
  }
  // CR 702.94a (D-274): a card is cast for its miracle cost from the hand it was revealed in.
  if (alternative === 'miracle' && obj.zone !== 'hand') return false;
  if (
    (alternative === 'madness' || alternative === 'miracle') &&
    alternativeOf(faceOf(state, obj), alternative) === null &&
    // CR 702.35a, 613.1f: or the madness a permanent gave the card (its cost is its mana cost, which a card with none cannot pay, CR 118.6).
    !(alternative === 'madness' && madnessCostOf(state, obj) !== null) &&
    // CR 702.94a: or the miracle a permanent gave the card, which it was revealed for (`GameObject.miracleGrant`); a card with no mana cost has a cost that cannot be paid (CR 118.6).
    !(
      alternative === 'miracle' &&
      obj.miracleGrant !== undefined &&
      obj.card !== null &&
      // A cost of its own ("miracle {0}") needs no mana cost to be based on.
      (obj.miracleGrant.cost !== undefined ||
        (definitionOf(state, obj.card).faces[face]?.manaCost?.length ?? 0) > 0)
    )
  ) {
    return false;
  }
  const spell = castAs(obj, seat, face);
  if (derive(state, spell).types.includes('land')) return false;
  if (castForbiddenByOwnAbility(state, seat, spell)) return false; // CR 101.2 (D-149)
  if (castForbiddenByOpponentsPermanent(state, seat, spell)) return false; // CR 101.2 (D-179, D-282: a free cast has X 0, CR 107.3b)
  // CR 608.2g, 307.1: no time while an effect resolves is one they could cast a sorcery (Teferi, Time Raveler).
  if (castHeldToSorceryTiming(state, seat)) return false;
  const kickedWays = hasKickedTargets(faceOf(state, spell)) ? [false, true] : [false];
  const from = obj.zone;
  const payments = modePayments(state, seat, spell);
  return kickedWays.some(
    (kicked) =>
      targetsPossible(state, seat, spell, false, kicked) &&
      payments.some((modes) =>
        canPayRequest(state, seat, spell, {
          seat,
          spell,
          zone: from,
          // D-350: a cast that pays the mana cost has no alternative cost.
          alternative:
            alternative === 'normal'
              ? undefined
              : alternative === 'freeGraveyard'
                ? 'free'
                : alternative,
          kicked,
          excluded: obj.id,
          // CR 702.120a, 118.9 (D-145): a free cast still pays the escalate cost of the fewest modes it must choose, and the cost of the modes chosen (D-433).
          ...modes,
          ...(anyManaType ? { anyType: true as const } : {}),
          ...(payInstead === undefined ? {} : { payInstead }),
        }),
      ),
  );
}

/** One way to cast or play a card: the object, and its face when the card has several. */
export interface FaceOption {
  readonly object: ObjectId;
  /** Present exactly when the card has more than one face to choose from. */
  readonly face?: number;
  /** CR 702.102a (Fuse): the option that casts both halves of the card as one spell; it has no `face`. */
  readonly fused?: true;
  /** A card of the graveyard cast by `playFromGraveyardEachType` that can be cast as several permanent types: one option for each. */
  readonly permanentType?: CardType;
}

/** A cast of a card of the graveyard that can be counted as several permanent types is one option for each (`playFromGraveyardEachType`: the player chooses one as it is cast). */
function withTypeChoices(state: GameState, seat: SeatId, options: FaceOption[]): FaceOption[] {
  return options.flatMap((o) => {
    const obj = getObject(state, o.object);
    if (obj.zone !== 'graveyard' || mayCastFromGraveyard(state, seat, obj)) return [o];
    const types = graveyardCastTypes(state, seat, obj);
    return types.length < 2 ? [o] : types.map((permanentType) => ({ ...o, permanentType }));
  });
}

function faceOptions(
  state: GameState,
  ids: readonly ObjectId[],
  allowed: (obj: GameObject, face: number) => boolean,
): FaceOption[] {
  const out: FaceOption[] = [];
  for (const id of ids) {
    const obj = getObject(state, id);
    // CR 722.3c (D-214): the copy of a prepare spell has one face, its own, and is offered without a choice of face.
    if (obj.prepareOf !== undefined) {
      if (allowed(obj, obj.face)) out.push({ object: id });
      continue;
    }
    if (obj.card === null) continue;
    const def = definitionOf(state, obj.card);
    for (const face of castableFaces(def)) {
      if (allowed(obj, face)) out.push(choosesFace(def) ? { object: id, face } : { object: id });
    }
  }
  return out;
}

/** Whether the card has a half with Aftermath (CR 702.127a): in a graveyard it may be cast from there. */
function hasAftermathHalf(state: GameState, obj: GameObject): boolean {
  return obj.card !== null && definitionOf(state, obj.card).faces.some((f) => hasAftermath(f));
}

/**
 * Every spell the seat could cast now from the hand, the command zone, or exile for a card on an
 * Adventure, one entry per castable face (CR 709.3, 712.11b, 715.3).
 */
export function castableObjects(state: GameState, seat: SeatId): FaceOption[] {
  const onAdventure = state.exile.filter((id) => getObject(state, id).onAdventure === true);
  const prepared = state.exile.filter((id) => getObject(state, id).prepareOf !== undefined);
  const fromGraveyard = [
    ...zoneList(state, 'graveyard', seat).filter(
      (id) =>
        mayCastFromGraveyard(state, seat, getObject(state, id)) ||
        graveyardPlayPermission(state, seat, getObject(state, id), false) !== null ||
        mayCastAdventureFromGraveyard(state, seat, getObject(state, id)) ||
        hasAftermathHalf(state, getObject(state, id)),
    ),
    // Issue 159: the cards of other players' graveyards that an effect lets the seat cast this turn.
    ...anyGraveyardCastable(state, seat),
    // Whispersteel Dagger: the cards of the graveyard of the player an event was about that a permission for the spells it describes covers.
    ...otherGraveyardSpellCards(state, seat, (owner) => zoneList(state, 'graveyard', owner)),
    // CR 404.1 (Coram): the cards put into the graveyard of another player from a library this turn.
    ...otherGraveyardCardsFromLibraries(state, seat),
  ];
  const playable = state.exile.filter(
    (id) =>
      !onAdventure.includes(id) &&
      (mayPlayFromExile(state, seat, getObject(state, id)) ||
        mayCastFromExileByOwnAbility(state, seat, getObject(state, id))),
  );
  const top = getSeat(state, seat).library[0];
  const candidates = [
    ...zoneList(state, 'hand', seat),
    ...zoneList(state, 'command', seat),
    ...onAdventure,
    ...prepared,
    ...fromGraveyard,
    ...playable,
    ...(top === undefined ? [] : [top]),
  ];
  const fusedOptions: FaceOption[] = zoneList(state, 'hand', seat).flatMap((id) =>
    canCast(state, seat, getObject(state, id), undefined, 0, true)
      ? [{ object: id, fused: true as const }]
      : [],
  );
  return [
    ...withTypeChoices(
      state,
      seat,
      faceOptions(state, candidates, (obj, face) => canCast(state, seat, obj, undefined, face)),
    ),
    ...fusedOptions,
  ];
}

/**
 * The cards (one entry per castable face) the seat could cast now for the alternative cost of `kind`
 * (CR 118.9, D-095, D-121): from the hand, the command zone or exile for an Adventure, where the face
 * lists that alternative cost, its condition holds and its whole cost can be paid. They are offered
 * beside the ordinary casts, one option per affordable alternative.
 */
export function alternativeCastObjects(
  state: GameState,
  seat: SeatId,
  kind: Exclude<CastAlternative, 'flashback'>,
): FaceOption[] {
  const onAdventure = state.exile.filter((id) => getObject(state, id).onAdventure === true);
  // Lorehold group 2 (CR 118.9): the cards in exile an effect lets the seat cast without paying their mana cost.
  const freeFromExile =
    kind === 'free'
      ? state.exile.filter(
          (id) =>
            !onAdventure.includes(id) &&
            mayPlayFromExile(state, seat, getObject(state, id), false, true),
        )
      : [];
  const candidates = [
    ...zoneList(state, 'hand', seat),
    ...zoneList(state, 'command', seat),
    ...onAdventure,
    // CR 118.9: the cards of the graveyard an effect lets the seat cast for their alternative costs.
    ...(kind === 'lifeForMana' || kind === 'energyGrant' || kind === 'manaGrant'
      ? []
      : zoneList(state, 'graveyard', seat).filter((id) =>
          wholeCardGranted(state, seat, getObject(state, id)),
        )),
    // CR 118.9 (Eye of Duskmantle): the cards of the graveyard a permanent lets the seat cast for life.
    ...(kind === 'lifeForMana'
      ? zoneList(state, 'graveyard', seat).filter(
          (id) =>
            graveyardPlayPermission(state, seat, getObject(state, id), false, undefined, true) !==
            null,
        )
      : []),
    ...freeFromExile,
    // CR 701.65a: the airbent cards in exile.
    ...(kind === 'airbend'
      ? state.exile.filter(
          (id) => !onAdventure.includes(id) && airbendPermitted(state, seat, getObject(state, id)),
        )
      : []),
    // CR 702.170d: the plotted cards of the seat in exile.
    ...(kind === 'free'
      ? state.exile.filter(
          (id) =>
            !onAdventure.includes(id) &&
            !freeFromExile.includes(id) &&
            mayCastPlotted(state, seat, getObject(state, id)),
        )
      : []),
    // `mayCastEachType`: the exiled cards a permission lets the seat cast without paying their mana costs.
    ...(kind === 'free'
      ? freeCastCards(state, seat).filter((id) => !freeFromExile.includes(id))
      : []),
    // Dracogenesis (CR 118.9): the cards in exile the seat may cast, for a permission with no limit that names no zone.
    ...(kind === 'free' &&
    onceCastSources(state).some((s) => s.unlimited === true && s.from === undefined)
      ? state.exile.filter(
          (id) =>
            !onAdventure.includes(id) &&
            !freeFromExile.includes(id) &&
            !mayCastPlotted(state, seat, getObject(state, id)) &&
            !freeCastCards(state, seat).includes(id) &&
            mayPlayFromExile(state, seat, getObject(state, id)),
        )
      : []),
    // Nashi (CR 118.9): the cards in exile a permission lets the seat cast by paying life equal to their mana value.
    ...(kind === 'lifeForMana'
      ? state.exile.filter(
          (id) =>
            !onAdventure.includes(id) &&
            mayPlayFromExile(state, seat, getObject(state, id), false, false, true),
        )
      : []),
    // CR 118.9 (`castOnceEachTurn`): the top card of the library, which a permanent may let the seat cast for the alternative cost ("from your hand or the top of your library").
    // Gwenom, Remorseless: or an effect that lets the seat cast it for life (`grantPlayFromLibraryTop`).
    ...((kind === 'free' || kind === 'lifeForMana') &&
    (onceCastSources(state).length > 0 || (kind === 'lifeForMana' && anyLibraryTopGrant(state)))
      ? getSeat(state, seat).library.slice(0, 1)
      : []),
    // Tlincalli Hunter (CR 118.9): the cards in exile the seat may cast, for an alternative cost a permanent gives for spells cast from exile.
    ...(kind === 'energyGrant'
      ? state.exile.filter(
          (id) => !onAdventure.includes(id) && mayPlayFromExile(state, seat, getObject(state, id)),
        )
      : []),
    // CR 118.9, 601.2a: the cards in the graveyard a permission lets the seat cast, for an alternative cost a permanent gives to the spells it casts.
    ...(kind === 'energyGrant' ? getSeat(state, seat).graveyard : []),
    // Fist of Suns ("spells you cast"): the cards in exile, the graveyard and on top of the library that the seat may cast.
    ...(kind === 'manaGrant' && altCostGrantSources(state).length > 0
      ? [
          ...state.exile.filter(
            (id) =>
              !onAdventure.includes(id) &&
              (mayPlayFromExile(state, seat, getObject(state, id)) ||
                mayCastFromExileByOwnAbility(state, seat, getObject(state, id))),
          ),
          ...getSeat(state, seat).graveyard,
          ...getSeat(state, seat).library.slice(0, 1),
        ]
      : []),
  ];
  return faceOptions(state, candidates, (obj, face) => canCast(state, seat, obj, kind, face));
}

/** The foretold cards of `seat` in exile it could cast now for their foretell cost (CR 702.143a, D-128). */
export function foretellCastObjects(state: GameState, seat: SeatId): ObjectId[] {
  return state.exile.filter((id) => {
    const obj = getObject(state, id);
    return obj.owner === seat && canCast(state, seat, obj, 'foretell');
  });
}

/** The cards in the seat's graveyard it could cast now for their escape cost (CR 702.138a, D-124). */
export function escapeObjects(state: GameState, seat: SeatId): FaceOption[] {
  // One option for each half of a split card a permanent gives escape (CR 709.3); the front face for every other card.
  return faceOptions(state, zoneList(state, 'graveyard', seat), (obj, face) =>
    canCast(state, seat, obj, 'escape', face),
  );
}

/** The cards in the seat's graveyard it could cast now with retrace (CR 702.81a, D-667): the card is castable and a land card can be discarded for it. */
export function retraceObjects(state: GameState, seat: SeatId): ObjectId[] {
  return zoneList(state, 'graveyard', seat).filter((id) =>
    canCast(state, seat, getObject(state, id), 'retrace'),
  );
}

/** The cards in the seat's graveyard it could cast now with jump-start (CR 702.133a): the card is castable and a card can be discarded for it. */
export function jumpStartObjects(state: GameState, seat: SeatId): ObjectId[] {
  return zoneList(state, 'graveyard', seat).filter((id) =>
    canCast(state, seat, getObject(state, id), 'jumpStart'),
  );
}

/** The cards in the seat's graveyard it could cast now for their `sacrificeFromGraveyard` cost (issue 159). */
export function sacrificeFromGraveyardObjects(state: GameState, seat: SeatId): ObjectId[] {
  return zoneList(state, 'graveyard', seat).filter((id) =>
    canCast(state, seat, getObject(state, id), 'sacrificeFromGraveyard'),
  );
}

/** The cards in the seat's graveyard it could cast now for their blitz cost (CR 702.152a): "You may cast this card from your graveyard using its blitz ability". */
export function blitzGraveyardObjects(state: GameState, seat: SeatId): ObjectId[] {
  return zoneList(state, 'graveyard', seat).filter((id) =>
    canCast(state, seat, getObject(state, id), 'blitz'),
  );
}

/** The cards in the seat's graveyard it could cast now for their harmonize cost (CR 702.180a). */
export function harmonizeObjects(state: GameState, seat: SeatId): ObjectId[] {
  return zoneList(state, 'graveyard', seat).filter((id) =>
    canCast(state, seat, getObject(state, id), 'harmonize'),
  );
}

/** The cards in the seat's graveyard it could cast now transformed for their disturb cost (CR 702.146a). */
export function disturbObjects(state: GameState, seat: SeatId): ObjectId[] {
  return zoneList(state, 'graveyard', seat).filter((id) =>
    canCast(state, seat, getObject(state, id), 'disturb', 1),
  );
}

/** The cards in the seat's graveyard it could cast now with flashback (CR 702.34a). */
export function flashbackObjects(state: GameState, seat: SeatId): ObjectId[] {
  return zoneList(state, 'graveyard', seat).filter((id) =>
    canCast(state, seat, getObject(state, id), 'flashback'),
  );
}

/** Every land the seat could play now, one entry per land face of a card with several (CR 712.12). */
export function playableLands(state: GameState, seat: SeatId): FaceOption[] {
  // Lobelia, Defender of Bag End (CR 305.1): a land card an effect lets the seat play without paying its mana cost is a land to play (`asLand`, as `canPlayLand` asks).
  const fromExile = state.exile.filter((id) =>
    mayPlayFromExile(state, seat, getObject(state, id), true),
  );
  const fromGraveyard = zoneList(state, 'graveyard', seat).filter(
    (id) =>
      mayPlayFromGraveyard(state, seat, getObject(state, id)) ||
      mayPlayLandByGraveyardEffect(state, seat, getObject(state, id)) ||
      graveyardPlayPermission(state, seat, getObject(state, id), true) !== null,
  );
  // CR 404.1 (Coram): a land put into the graveyard of another player from a library this turn.
  fromGraveyard.push(...otherGraveyardCardsFromLibraries(state, seat));
  // CR 305.1, 401.5: the top card of the library (`playLandsFromTopOfLibrary`).
  const top = getSeat(state, seat).library[0];
  const fromLibrary =
    top !== undefined && libraryLandPermission(state, seat, getObject(state, top)) ? [top] : [];
  return faceOptions(
    state,
    [...zoneList(state, 'hand', seat), ...fromExile, ...fromGraveyard, ...fromLibrary],
    (obj, face) => canPlayLand(state, seat, obj, face),
  );
}
