/**
 * "If a card would be put into an opponent's graveyard from anywhere, instead exile it with a void counter on it." (issue 102, Dauthi Voidwalker; CR 614.1a, 400.3, 122.1): the
 * replacement effects of permanents on the battlefield (`exileInsteadOfOpponentGraveyard`) that change where a card goes when it would be put into the graveyard of an opponent of
 * the permanent's controller. `moveObject` (zones.ts) asks `opponentGraveyardReplacement` for every move to a graveyard of a card, so destruction, mill, discard, a spell that
 * resolves and the rest are all covered. A replacement is read from the battlefield as the event begins (CR 614.12); the oldest permanent's applies when several do (CR 616.1, `docs/ROADMAP.md`).
 */

import type { CardId, ObjectId, SeatId } from '../ids';
import { definitionOf } from '../state/ops';
import type { GameObject, GameState } from '../state/types';
import { controllerOf } from './control';
import { derive } from './derive';
import { exilesOwnGraveyardOf, linkingExileControllerOf } from './die-replacement';
import { printedFaceOf } from './layouts';
import { manaSpentOf } from './mana-spent';

/**
 * "If a card you didn't control would be put into an opponent's graveyard from anywhere, exile it instead." (Valgavoth, Terror Eater; CR 614.1a, 400.3, 607.2a): the permanent whose
 * replacement exiles `card`, which remembers it, or null. The card is in the graveyard of an opponent of that permanent's controller and, when it is a permanent or a spell, was not
 * controlled by them. The oldest permanent's applies when several do (CR 616.1, `docs/ROADMAP.md`). `sources` are the permanents named before the first of several objects that leave
 * together moved (CR 614.12); left out, the battlefield as it is.
 */
export function linkingGraveyardReplacement(
  state: GameState,
  card: GameObject,
  sources: readonly ObjectId[] = state.battlefield,
): ObjectId | null {
  if (card.card === null) return null;
  const ordered = [...sources].sort(
    (a, b) => (state.objects[a]?.timestamp ?? 0) - (state.objects[b]?.timestamp ?? 0),
  );
  const controlled = card.zone === 'battlefield' || card.zone === 'stack';
  for (const id of ordered) {
    const controller = linkingExileControllerOf(state, id);
    if (controller === null || card.owner === controller) continue;
    if (controlled && controllerOf(state, card) === controller) continue;
    return id;
  }
  return null;
}

/** The counter the card is exiled with, or null when no permanent replaces it going to its owner's graveyard. */
export function opponentGraveyardReplacement(state: GameState, card: GameObject): string | null {
  // A token is no card (CR 111.1): it is not put into a graveyard as a card.
  if (card.card === null) return null;
  const sources = state.battlefield
    .filter((id) => state.objects[id] !== undefined)
    .sort((a, b) => (state.objects[a]?.timestamp ?? 0) - (state.objects[b]?.timestamp ?? 0));
  for (const id of sources) {
    const source = state.objects[id];
    if (source === undefined) continue;
    const controller: SeatId = controllerOf(state, source);
    // "An opponent's graveyard": the graveyard of the owner of the card, an opponent of the controller of the permanent.
    if (card.owner === controller) continue;
    for (const a of derive(state, source).abilities) {
      if (a.kind === 'replacement' && a.replacement.kind === 'exileInsteadOfOpponentGraveyard') {
        return a.replacement.counter;
      }
    }
  }
  return null;
}

/**
 * "If a card or token would be put into your graveyard from anywhere, exile it instead." (Hades, Sorcerer of Eld; CR 614.1a, 400.3, 111.1, 614.12): whether a permanent controlled by the
 * owner of `obj` has that replacement as the event begins. `sources` are the permanents named before the first of several objects that leave together moved (`replacementSources`), so the
 * permanent with the ability replaces the moves of those that leave with it, and its own; left out, the battlefield as it is. A token is replaced too ("card or token").
 */
export function exilesInsteadOfOwnGraveyard(
  state: GameState,
  obj: GameObject,
  sources: readonly ObjectId[] = state.battlefield,
): boolean {
  return sources.some((id) => {
    const covers = exilesOwnGraveyardOf(state, id);
    return covers === 'every' || covers === obj.owner;
  });
}

/**
 * "If a card that has a cycling ability would be put into your graveyard from anywhere and it wasn't cycled, exile it instead." (Abandoned Sarcophagus; CR 614.1a, 702.29a, 400.3): whether a
 * permanent on the battlefield controlled by the card's owner has that replacement and the card has a cycling or typecycling ability (printed, in any zone). `cycled` is the discard that
 * pays a cycling cost: the card is cycled and goes to the graveyard (CR 702.29c). The oldest permanent's applies when several do (CR 616.1, `docs/ROADMAP.md`); they all exile it.
 */
export function exilesUncycledCyclingCard(
  state: GameState,
  card: GameObject,
  cycled: boolean,
): boolean {
  if (cycled || card.card === null) return false;
  const hasCycling = definitionOf(state, card.card).faces.some((f) =>
    f.abilities.some(
      (a) =>
        a.kind === 'keyword' && (a.keyword.kind === 'cycling' || a.keyword.kind === 'typecycling'),
    ),
  );
  if (!hasCycling) return false;
  return state.battlefield.some((id) => {
    const source = state.objects[id];
    if (source === undefined || controllerOf(state, source) !== card.owner) return false;
    return derive(state, source).abilities.some(
      (a) =>
        a.kind === 'replacement' &&
        a.replacement.kind === 'exileUncycledCyclingCardInsteadOfGraveyard',
    );
  });
}

/**
 * "If ~ would enter and it wasn't cast or no mana was spent to cast it, exile it instead." (Primeval Spawn; CR 614.1a, 614.12, 601.2h): whether `obj` (about to enter the battlefield, from
 * the stack or another zone) has that ability on its printed face `face` and is neither a spell that was cast nor one with mana spent on it. A copy of a spell was not cast (CR 707.10).
 */
export function exilesItselfInsteadOfEntering(
  state: GameState,
  obj: GameObject,
  face: number,
): boolean {
  if (obj.card === null) return false;
  const printed = definitionOf(state, obj.card).faces[face];
  if (
    printed?.abilities.some(
      (a) => a.kind === 'replacement' && a.replacement.kind === 'exileUnlessCastWithMana',
    ) !== true
  ) {
    return false;
  }
  const cast = obj.zone === 'stack' && obj.stack?.kind === 'spell' && obj.copyOf === undefined;
  return !cast || manaSpentOf(obj) === 0;
}

/**
 * Whether the object has the replacement effect `kind` of itself, as it is as the event begins (CR 614.12). The printed face it has up is looked at first, which costs nothing and is false
 * for almost every object; a permanent that lost its abilities no longer has it (`derive`, CR 614.6).
 */
function hasOwnReplacement(
  state: GameState,
  obj: GameObject,
  card: CardId,
  kind: 'exileInsteadOfGraveyard' | 'shuffleIntoLibraryInsteadOfGraveyard',
): boolean {
  const printed = printedFaceOf(definitionOf(state, card), obj);
  if (
    printed?.abilities.some((a) => a.kind === 'replacement' && a.replacement.kind === kind) !== true
  ) {
    return false;
  }
  return derive(state, obj).abilities.some(
    (a) => a.kind === 'replacement' && a.replacement.kind === kind,
  );
}

/**
 * "If ~ would be put into a graveyard from anywhere, exile it instead." (Luminous Phantom, issue 839; CR 614.1a, 614.6, 400.3): whether the object has that ability itself. A token is no
 * card and is never put into a graveyard as one (CR 111.1).
 */
export function exilesItselfInsteadOfGraveyard(state: GameState, obj: GameObject): boolean {
  if (obj.card === null) return false;
  return hasOwnReplacement(state, obj, obj.card, 'exileInsteadOfGraveyard');
}

/**
 * "If ~ would be put into a graveyard from anywhere, reveal ~ and shuffle it into its owner's library instead." (Blightsteel Colossus; CR 614.1a, 614.6, 701.20a, 701.24): whether the
 * object has that ability itself, in any zone where it has its face up. A token copy has it too: it goes to the library and ceases to exist there (CR 111.7, 704.5d); it is no card, so it
 * has no printed face to look at and its derived abilities decide.
 */
export function shufflesItselfInsteadOfGraveyard(state: GameState, obj: GameObject): boolean {
  if (obj.card === null) {
    return derive(state, obj).abilities.some(
      (a) =>
        a.kind === 'replacement' && a.replacement.kind === 'shuffleIntoLibraryInsteadOfGraveyard',
    );
  }
  return hasOwnReplacement(state, obj, obj.card, 'shuffleIntoLibraryInsteadOfGraveyard');
}
