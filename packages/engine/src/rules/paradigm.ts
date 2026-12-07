/**
 * Paradigm (CR number unchecked: the CR text was not available when this was written): "Then exile this spell. After you first resolve a spell with this name, you may cast a copy of
 * it from exile without paying its mana cost at the beginning of each of your first main phases."
 *
 * The keyword is a static ability of an instant or a sorcery that works while the spell is on the stack (`paradigms`): the card goes to exile as the spell resolves in place of the
 * graveyard (a spell that is countered or fizzles does not get here). The first time a spell with that name resolves for its controller, the resolution creates a delayed triggered ability
 * of that player (`paradigmTrigger`, CR 603.7, 603.7d) that triggers at the beginning of each of their first (precombat) main phases for the rest of the game. It is about the card, not
 * about the object in exile (a ruling of the card: once the spell has resolved, it does not matter what happens to the card in exile), so its effect makes the copy from the card
 * (`copyCardByIdAndCast`) and its controller may decline to cast it. A later resolution of a spell with the same name, a copy included, creates no second ability.
 */
import type { CardFace } from '../cards/definition';
import type { CardId, ObjectId, SeatId } from '../ids';
import type { DelayedTrigger, GameObject, GameState, TriggeredAbility } from '../state/types';

/** Whether the face has Paradigm (several instances are redundant). */
export function hasParadigm(face: CardFace | null): boolean {
  return (face?.abilities ?? []).some((a) => a.kind === 'keyword' && a.keyword.kind === 'paradigm');
}

/**
 * Whether the resolving spell is exiled by its Paradigm: an instant or sorcery card with the keyword (a copy of a spell is no card and ceases to exist instead) that would go to
 * the graveyard, and that no other effect or keyword sends elsewhere.
 */
export function paradigms(
  face: CardFace | null,
  obj: GameObject,
  otherPlace: { readonly permanent: boolean; readonly elsewhere: boolean },
): boolean {
  return (
    !otherPlace.permanent &&
    !otherPlace.elsewhere &&
    obj.card !== null &&
    obj.stack?.kind === 'spell' &&
    obj.stack.flashback !== true &&
    obj.stack.jumpStart !== true &&
    obj.stack.aftermath !== true &&
    obj.stack.alt !== 'harmonize' &&
    obj.stack.exileInstead !== true &&
    hasParadigm(face)
  );
}

/** The card a resolving spell with Paradigm stands for: the card itself, or the card a copy of the spell copies; null for a spell without the keyword. */
export function paradigmCard(face: CardFace | null, obj: GameObject): CardId | null {
  return hasParadigm(face) ? (obj.card ?? obj.copyOf ?? null) : null;
}

/** "You may cast a copy of it from exile without paying its mana cost at the beginning of each of your first main phases". */
function paradigmAbility(card: CardId): TriggeredAbility {
  return {
    kind: 'triggered',
    trigger: { kind: 'step', step: 'main1', whose: 'you' },
    effect: { kind: 'copyCardByIdAndCast', card },
  };
}

/** Whether `controller` already has the delayed ability of this card (they have resolved a spell with its name before). */
function hasParadigmTrigger(state: GameState, card: CardId, controller: SeatId): boolean {
  return state.delayedTriggers.some(
    (d) =>
      d.controller === controller &&
      d.ability.effect.kind === 'copyCardByIdAndCast' &&
      d.ability.effect.card === card,
  );
}

/**
 * The delayed triggered ability a resolution creates the first time (CR 603.7, 603.7d: it belongs to the controller of the spell); null when they have it already. `source` is the
 * card in exile it was made for, or the resolved spell when that was a copy; the ability does not look at it.
 */
export function paradigmTrigger(
  state: GameState,
  card: CardId,
  source: ObjectId,
  controller: SeatId,
): DelayedTrigger | null {
  if (hasParadigmTrigger(state, card, controller)) return null;
  return { source, controller, repeat: true, ability: paradigmAbility(card) };
}
