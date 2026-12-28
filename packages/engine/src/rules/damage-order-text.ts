/**
 * The words of an effect that modifies a damage event, for the question that asks which to apply first (CR 616.1, D-191), built from what
 * the engine holds: "Prevent the next 3 damage that would be dealt to you this turn". The recipient is the one of the event (a shield
 * made for "each creature you control" is one effect for each creature, and a group of recipients is not listed in a question about one
 * of them). Nothing here reads hidden information.
 */
import type { PreventScope } from '../ast/types';
import type { ObjectId } from '../ids';
import type { DamageRecipient } from '../state/combat-types';
import type { GameState } from '../state/types';
import { bonusWords } from './damage-bonus';
import type { DamageModifier } from './damage-modifier';
import { derive } from './derive';
import { describeFilter } from './search-prompt';

const SCOPE_WORDS: Readonly<Record<PreventScope, string>> = {
  all: 'damage',
  combat: 'combat damage',
  noncombat: 'noncombat damage',
};

/** The name of a permanent as it is now, or as it last was. */
export function nameOf(state: GameState, id: ObjectId): string {
  const live = state.objects[id];
  if (live !== undefined) return derive(state, live).name;
  return state.lki[id]?.characteristics.name ?? 'a source';
}

/** "you" for the player the question is about, "Grizzly Bears" for a permanent. */
function recipientWords(state: GameState, to: DamageRecipient): string {
  return to.kind === 'player' ? 'you' : nameOf(state, to.id);
}

/** What the effect says, in the words of a card: for the shield, static ability or redirection `modifier` that applies to damage dealt to `to`. */
export function modifierText(
  state: GameState,
  modifier: DamageModifier,
  to: DamageRecipient,
): string {
  const { origin } = modifier;
  if (origin.kind === 'increase') {
    // CR 614.1a: "it deals that much damage plus 2 instead", "it deals double that damage instead".
    return `${bonusWords(state, origin.bonus)} (${nameOf(state, origin.bonus.object)})`;
  }
  if (origin.kind === 'mill') {
    // CR 614.1a, 701.17a: "instead that player mills that many cards".
    const fed =
      origin.mill.counters === undefined ? '' : `put ${origin.mill.counters} counters and `;
    const who = nameOf(state, origin.mill.object);
    return fed === ''
      ? `Mill that many cards instead (${who})`
      : `Instead, ${fed}mill that many cards (${who})`;
  }
  if (origin.kind === 'redirect') {
    // CR 614.9 (D-192): the same damage is dealt to the creature with the effect instead.
    // CR 614.9 (Harsh Judgment): the damage is dealt to the controller of its source instead.
    if (origin.redirect.player !== undefined) {
      return `Deal it to the controller of its source instead (${nameOf(state, origin.redirect.object)})`;
    }
    return `Deal it to ${nameOf(state, origin.redirect.object)} instead`;
  }
  if (origin.kind === 'static') {
    const { prevention } = origin;
    if (prevention.around === 'dealtByAttached') {
      const host = state.objects[prevention.object]?.attachedTo ?? null;
      const by = host === null ? 'the permanent it is attached to' : nameOf(state, host);
      return `Prevent all ${SCOPE_WORDS[prevention.scope]} that would be dealt by ${by} (${nameOf(state, prevention.object)})`;
    }
    if (prevention.around === 'dealtByYourSpellsToOpponents') {
      return `Prevent all ${SCOPE_WORDS[prevention.scope]} that a spell its controller controls would deal to an opponent, and create a token for each 1 damage prevented (${nameOf(state, prevention.object)})`;
    }
    if (prevention.around === 'dealtByYourSourcesToOpponents') {
      return `Prevent all ${SCOPE_WORDS[prevention.scope]} that a source its controller controls would deal to an opponent, and each opponent mills that many cards (${nameOf(state, prevention.object)})`;
    }
    if (prevention.around === 'dealtByThis') {
      return `Prevent all ${SCOPE_WORDS[prevention.scope]} that would be dealt by ${nameOf(state, prevention.object)}`;
    }
    if (prevention.around === 'dealtToYouAndYourPermanents') {
      return `Prevent half of the ${SCOPE_WORDS[prevention.scope]} that would be dealt to its controller and their permanents, rounded up (${nameOf(state, prevention.object)})`;
    }
    if (prevention.around === 'dealtToYouAndYourPlaneswalkers') {
      const but = prevention.keep === undefined ? 'all' : `all but ${prevention.keep} of the`;
      return `Prevent ${but} ${SCOPE_WORDS[prevention.scope]} that would be dealt to its controller and their planeswalkers`;
    }
    if (prevention.around === 'dealtToYourOther') {
      const but = prevention.keep === undefined ? 'all' : `all but ${prevention.keep} of the`;
      const words =
        prevention.recipients === undefined ? '' : describeFilter(prevention.recipients);
      return `Prevent ${but} ${SCOPE_WORDS[prevention.scope]} that would be dealt to another ${words === '' ? 'permanent' : words} its controller controls (${nameOf(state, prevention.object)})`;
    }
    if (prevention.around === 'dealtToYour') {
      const words =
        prevention.recipients === undefined ? '' : describeFilter(prevention.recipients);
      return `Prevent all ${SCOPE_WORDS[prevention.scope]} that would be dealt to ${words === '' ? 'permanents' : words} its controller controls (${nameOf(state, prevention.object)})`;
    }
    if (prevention.around === 'dealtToYouOnly') {
      const how = prevention.prevent === undefined ? 'all' : `${prevention.prevent} of the`;
      return `Prevent ${how} ${SCOPE_WORDS[prevention.scope]} that would be dealt to its controller (${nameOf(state, prevention.object)})`;
    }
    if (prevention.around === 'dealtToYouAndYourOtherPermanents') {
      return `Prevent all ${SCOPE_WORDS[prevention.scope]} that would be dealt to its controller and their other permanents (${nameOf(state, prevention.object)})`;
    }
    return `Prevent all ${SCOPE_WORDS[prevention.scope]} that would be dealt to ${nameOf(state, prevention.object)}`;
  }
  const c = origin.shield.change;
  const amount = c.amount === 'all' ? 'all' : `the next ${c.amount}`;
  const where = c.recipients?.kind === 'any' ? '' : ` to ${recipientWords(state, to)}`;
  let by = '';
  if (c.sources !== undefined) {
    by = ` by ${c.sources.map((id) => nameOf(state, id)).join(' and ')}`;
  } else if (c.sourceFilter !== undefined) {
    const words = describeFilter(c.sourceFilter.filter);
    by = ` by ${words === '' ? 'a source' : `a ${words}`}`;
  }
  return `Prevent ${amount} ${SCOPE_WORDS[c.scope]} that would be dealt${where}${by} this turn`;
}
