/**
 * chooseCards (CR 701.23 Search, CR 701.9 Discard): the player picks between `min` and `max` of the
 * engine's legal cards. The ORDER of the picks is part of the answer, because a search assigns its
 * destinations in that order (the first card found goes to the first destination), so selection
 * keeps the order of the clicks. Pure functions, unit tested without a DOM.
 */

import type {
  ChooseCardsDecision,
  Cost,
  Effect,
  GameView,
  ObjectId,
  ObjectView,
} from '@commander-arena/engine';
import { coversCardTypes, onePerCardType, sharesLandType } from '@commander-arena/engine';
import {
  cardNoun,
  chosenCardMoveText,
  findEffect,
  findEffects,
  lookAtTopText,
} from '../../game/artifacts-text';
import { castFreeText } from '../../game/dinosaurs-text';
import { beholdQuality, beholdReminder } from '../../game/dragons-text';
import { possessiveOf, seatNameOf } from '../../game/seat-name';
import { findUnless } from '../../game/unless-text';
import { type Index, myHand, nameOf, plural, stackName } from './lookup';
import { unlessPaysPrompt, wardPrompt } from './optional';
import { togglePermanent } from './permanents';

type Range = Pick<ChooseCardsDecision, 'min' | 'max'> &
  Partial<
    Pick<
      ChooseCardsDecision,
      | 'orSingle'
      | 'sameGraveyard'
      | 'shareLandType'
      | 'minCardTypes'
      | 'minTotalManaValue'
      | 'totalManaValue'
      | 'maxTotalManaValue'
      | 'maxTotalPower'
      | 'distinctNames'
      | 'onePerCardType'
      | 'payableSets'
    >
  >;

/**
 * Toggles a card, keeping the order of the picks. Clicking a chosen card takes it back (the later
 * picks move up); with one card allowed a click on another swaps; with room for several a click
 * beyond `max` is ignored; a card that is not legal is never chosen.
 */
export function toggleFound(
  chosen: readonly ObjectId[],
  decision: Pick<ChooseCardsDecision, 'legal' | 'max'>,
  id: ObjectId,
): readonly ObjectId[] {
  return togglePermanent(chosen, decision, id);
}

/** Whether the picks are no cards or the members, in any order, of one of the sets a splice question lists as payable. */
function isPayableSet(
  chosen: readonly ObjectId[],
  sets: NonNullable<Range['payableSets']>,
): boolean {
  if (chosen.length === 0) return true;
  return sets.some((set) => set.length === chosen.length && chosen.every((id) => set.includes(id)));
}

/** Whether the picks are in one graveyard, where the decision asks that (CR 404.1). */
function oneGraveyard(chosen: readonly ObjectId[], decision: Range): boolean {
  const owners = decision.sameGraveyard;
  return owners === undefined || new Set(chosen.map((id) => owners[id])).size <= 1;
}

/** True when the picks have a mana value over the limit the decision sets (none: false). */
function overTotal(chosen: readonly ObjectId[], decision: Range): boolean {
  return [decision.totalManaValue, decision.maxTotalManaValue, decision.maxTotalPower].some(
    (total) =>
      total !== undefined && chosen.reduce((n, id) => n + (total.values[id] ?? 0), 0) > total.limit,
  );
}

/** The total mana value of the picks, by the values the decision lists (CR 701.59a, collect evidence). */
function pickedValue(chosen: readonly ObjectId[], need: NonNullable<Range['minTotalManaValue']>) {
  return chosen.reduce((n, id) => n + (need.values[id] ?? 0), 0);
}

/**
 * True when the picks may be sent: between `min` and `max` cards (zero is fine for a search). A discard "unless you
 * discard an artifact card" (D-139, `orSingle`) takes exactly `max` cards, or one card of its list alone.
 */
export function foundReady(chosen: readonly ObjectId[], decision: Range): boolean {
  // D-262: "up to two basic land cards that share a land type": the cards picked need a land type in common, which the engine would refuse otherwise.
  if (decision.shareLandType !== undefined && !sharesLandType(chosen, decision.shareLandType)) {
    return false;
  }
  // CR 404.1: "from a single graveyard": the cards picked are all in one player's graveyard.
  if (!oneGraveyard(chosen, decision)) return false;
  // CR 205.2a: "any number of cards ... with four or more card types among them": the cards picked together need that many card types (none is declining), which the engine would
  // refuse otherwise.
  if (decision.minCardTypes !== undefined && !coversCardTypes(chosen, decision.minCardTypes)) {
    return false;
  }
  // CR 701.59a: "collect evidence 8": the cards picked together need that total mana value (none is declining), which the engine would refuse otherwise.
  if (
    decision.minTotalManaValue !== undefined &&
    chosen.length > 0 &&
    pickedValue(chosen, decision.minTotalManaValue) < decision.minTotalManaValue.amount
  ) {
    return false;
  }
  // CR 205.2a: "up to one card of each card type": no two cards picked share a card type, which the engine would refuse otherwise.
  if (decision.onePerCardType !== undefined && !onePerCardType(chosen, decision.onePerCardType)) {
    return false;
  }
  // CR 201.2b: "any number of cards with different names": no two cards picked share a name, which the engine would refuse otherwise.
  if (
    decision.distinctNames !== undefined &&
    new Set(chosen.map((id) => decision.distinctNames?.[id])).size !== chosen.length
  ) {
    return false;
  }
  // CR 702.47a, 601.2f (Splice): the cards picked together must be one of the sets whose splice costs can be paid with the spell's cost (none is declining), which the engine would
  // refuse otherwise.
  if (decision.payableSets !== undefined && !isPayableSet(chosen, decision.payableSets)) {
    return false;
  }
  // CR 202.3: "any number of cards with total mana value N or less": the cards picked may not add up to more, which the engine would refuse otherwise.
  if (overTotal(chosen, decision)) return false;
  const { orSingle } = decision;
  if (orSingle !== undefined && chosen.length !== decision.max) {
    const [only] = chosen;
    return chosen.length === 1 && only !== undefined && orSingle.includes(only);
  }
  return chosen.length >= decision.min && chosen.length <= decision.max;
}

/** Why Confirm is disabled (its tooltip), or null when the picks may be sent. */
export function foundHint(chosen: readonly ObjectId[], decision: Range): string | null {
  if (foundReady(chosen, decision)) return null;
  if (
    decision.shareLandType !== undefined &&
    chosen.length >= decision.min &&
    chosen.length <= decision.max
  ) {
    return 'Choose lands that share a land type';
  }
  if (!oneGraveyard(chosen, decision)) return 'Choose cards from one graveyard';
  // CR 702.47a, 601.2f (Splice): the splice costs of the cards picked have to be payable together with the cost of the spell.
  if (decision.payableSets !== undefined) {
    return 'Choose cards whose splice costs you can pay together with the spell’s cost';
  }
  // CR 208.1 (Moorland Rescuer): "total power X or less".
  if (decision.maxTotalPower !== undefined && overTotal(chosen, decision)) {
    return `Choose cards with total power ${decision.maxTotalPower.limit} or less`;
  }
  if (overTotal(chosen, decision)) {
    return `Choose cards with total mana value ${(decision.totalManaValue ?? decision.maxTotalManaValue)?.limit ?? 0} or less`;
  }
  if (decision.minTotalManaValue !== undefined) {
    return `Choose cards with total mana value ${decision.minTotalManaValue.amount} or greater, or none`;
  }
  if (decision.minCardTypes !== undefined) {
    return `Choose cards with ${decision.minCardTypes.count} or more card types among them, or none`;
  }
  if (decision.onePerCardType !== undefined) {
    return 'Choose up to one card of each card type: no two may share a card type';
  }
  if (decision.distinctNames !== undefined) {
    return 'Choose cards with different names: no two may share a name';
  }
  if (decision.orSingle !== undefined) {
    return `Choose ${plural(decision.max, 'card')}, or one card marked “${ALONE}”`;
  }
  return chosen.length < decision.min
    ? `Choose ${plural(decision.min - chosen.length, 'more card')}`
    : `Choose at most ${decision.max}`;
}

/** The mark of a card that may be discarded alone instead of the full count (D-139). */
export const ALONE = 'enough alone';

/** "1st", "2nd", "3rd", "4th", "11th", "22nd". */
export function ordinal(n: number): string {
  const rest = n % 100;
  if (rest >= 11 && rest <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

/**
 * True when the cards of a `lookTake` question were revealed to everyone ("Reveal the top five cards of your library", D-396, CR 701.20a), not only looked at:
 * the engine's own words say so (the effect of a spell is not in the view).
 */
export function lookTakeRevealed(
  decision: Pick<ChooseCardsDecision, 'purpose' | 'prompt'>,
): boolean {
  return decision.purpose === 'lookTake' && decision.prompt.startsWith('Reveal the top');
}

/** Where a looked-at card goes when taken (D-145): into the hand (the default), onto the battlefield, or into exile face down; or it stays on top of the library (Cream of the Crop). */
export type TakeTo =
  | 'hand'
  | 'battlefield'
  | 'exileFaceDown'
  | 'exile'
  | 'top'
  | 'manifest'
  | 'reveal'
  | 'graveyard';

/**
 * Where the card taken from the top of the library goes, read from the `lookAtTop` of the ability on the stack; the hand
 * when the view does not show the ability (a spell's effect is not in the view): nothing is guessed beyond the default.
 */
export function lookTakeDestination(
  decision: Pick<ChooseCardsDecision, 'source'> &
    Partial<Pick<ChooseCardsDecision, 'prompt' | 'toGraveyard'>>,
  index: Index,
): TakeTo {
  if (decision.toGraveyard === true) return 'graveyard';
  // Selective Adaptation (CR 608.2d): a card chosen for a keyword goes into the hand unless it is the one chosen card that enters the battlefield, which the engine's own words ask for
  // (a spell's effect is not in the view, so the words are what there is to read).
  if (decision.prompt?.startsWith('Put one of the chosen cards onto the battlefield') === true) {
    return 'battlefield';
  }
  const to = sourceEffect(decision, index, 'lookAtTop')?.take.to ?? 'hand';
  // A card taken to be cast ("You may cast ... from among them") is chosen by the question of the cast (purpose 'cast'), never by this one.
  if (to === 'castFree') return 'hand';
  // Gonti: a card exiled face down from another player's library, remembered by no permanent, is shown as any card exiled face down.
  return to === 'exileFaceDownUnlinked' ? 'exileFaceDown' : to;
}

/**
 * "cast" or "play": what the controller does with the card (D-145, CR 608.2g). The engine's own words say it ("You may play the
 * exiled card without paying its mana cost"), so a spell's question, whose effect the view does not carry, reads right too.
 */
export function castVerb(decision: Pick<ChooseCardsDecision, 'prompt'>): 'cast' | 'play' {
  return decision.prompt.startsWith('You may play ') ? 'play' : 'cast';
}

/** Where a card chosen by a question of purpose `move` goes (the engine's `ChooseMoveInstruction.to`). */
export type MoveTo = 'exile' | 'hand' | 'graveyard' | 'library' | 'battlefield' | 'command';

/**
 * Where the cards of a `move` question go, read from the engine's own words: its prompt always ends "... to put into exile", "... to put
 * into your hand", "... to put onto the battlefield" and so on (`runChooseMove`), and "no card in it can be put ..." for a hand looked at.
 * Without a prompt, or with words it does not know, the card goes onto the battlefield, which is what the question was first made for.
 */
export function moveDestination(decision: Partial<Pick<ChooseCardsDecision, 'prompt'>>): MoveTo {
  const words =
    /\b(?:to put|can be put) (into exile|into (?:your|their) (hand|graveyard|library)|into the command zone|onto the battlefield)/u.exec(
      decision.prompt ?? '',
    );
  if (words === null) return 'battlefield';
  if (words[1] === 'into exile') return 'exile';
  if (words[1] === 'into the command zone') return 'command';
  if (words[2] === 'hand' || words[2] === 'graveyard' || words[2] === 'library') return words[2];
  return 'battlefield';
}

/** The badge of a card chosen for a `move` question. */
const MOVE_BADGE: Readonly<Record<MoveTo, string>> = {
  exile: 'Exile',
  hand: 'Hand',
  graveyard: 'Graveyard',
  library: 'Library',
  battlefield: 'Put',
  command: 'Command zone',
};

/** The title of the panel of a `move` question, before "for <the card or ability>". */
const MOVE_TITLE: Readonly<Record<MoveTo, string>> = {
  exile: 'Exile',
  hand: 'Put into your hand',
  graveyard: 'Put into your graveyard',
  library: 'Put into your library',
  battlefield: 'Put onto the battlefield',
  command: 'Put into the command zone',
};

const MOVE_CONFIRM: Readonly<Record<MoveTo, string>> = {
  exile: 'Exile',
  hand: 'Put into hand',
  graveyard: 'Put into graveyard',
  library: 'Put into library',
  battlefield: 'Put onto battlefield',
  command: 'Put into command zone',
};

/** The label of the Confirm button: a search that finds nothing says so. */
export function confirmLabel(
  decision: Pick<ChooseCardsDecision, 'purpose'> &
    Partial<Pick<ChooseCardsDecision, 'prompt' | 'min' | 'to' | 'minCardTypes' | 'lookOnly'>>,
  chosen: readonly ObjectId[],
  to: TakeTo = 'hand',
): string {
  // Urza's Bauble: the card is only looked at.
  if (decision.lookOnly === true) return 'Done';
  // D-145: "You may cast a spell ... without paying its mana cost": cast it, or decline.
  if (decision.purpose === 'cast') {
    const verb = castVerb({ prompt: decision.prompt ?? '' });
    return chosen.length === 0 ? `Don't ${verb}` : `${capital(verb)} it`;
  }
  // CR 702.47a (Splice): the cards revealed and spliced onto the Arcane spell being cast, or none.
  if (decision.purpose === 'splice') return chosen.length === 0 ? "Don't splice" : 'Splice';
  // D-151 (CR 701.4a): reveal a card from the hand or choose a permanent; the choice is made, so there is no "none".
  if (decision.purpose === 'behold') return 'Behold';
  // D-225 (CR 701.20a): the card revealed for a land's "you may reveal a card"; the choice is made, so there is no "none".
  if (decision.purpose === 'reveal') return 'Reveal';
  // D-232: the card an opponent puts on the bottom of the other player's library (Coin of Fate); the choice is made, so there is no "none".
  if (decision.purpose === 'split') return 'Choose';
  // D-232: the card a permanent becomes a copy of (Spirit of Resilience); the choice is made, so there is no "none".
  if (decision.purpose === 'copy') return 'Copy';
  // D-272: a creature card of a graveyard chosen for Dawnbreak Reclaimer's pair; the choice is made, so there is no "none".
  if (decision.purpose === 'pair') return 'Choose';
  // D-303 (CR 700.3): the cards of pile 1; the others are pile 2, and either pile may be empty.
  if (decision.purpose === 'separate') return 'Make the piles';
  // CR 608.2d (Extract Brain): the cards of the own hand another player looks at; the number is fixed, so there is no "none".
  if (decision.purpose === 'handChoice' || decision.purpose === 'drawEmpty') return 'Choose';
  // CR 607.2a (Living Lore): the card exiled as the creature enters; the choice is made, so there is no "none".
  if (decision.purpose === 'entersExile') return 'Exile';
  // CR 614.12, 701.9 (Mox Diamond): the land card discarded as the artifact would enter, or none (it goes to the graveyard).
  if (decision.purpose === 'entersDiscard') {
    return chosen.length === 0 ? "Don't discard" : 'Discard';
  }
  // Library of Leng: the cards being discarded that go on top of the library instead, or none (they are discarded as usual).
  if (decision.purpose === 'discardToTop') {
    return chosen.length === 0 ? "Don't put on top" : 'Put on top';
  }
  // CR 103.6 (Gemstone Caverns): the card exiled from the hand after the land begins the game on the battlefield; one card, no "none".
  if (decision.purpose === 'openingExile') return 'Exile';
  // D-151 (CR 701.9): "Discard any number of cards": Confirm works with none.
  if (decision.purpose === 'discard' && chosen.length === 0 && (decision.min ?? 1) === 0) {
    return 'Discard none';
  }
  if (decision.purpose === 'search') return chosen.length === 0 ? 'Find nothing' : 'Confirm';
  if (decision.purpose === 'putOnTop') {
    return decision.to === 'bottom' ? 'Put on the bottom' : 'Put on top';
  }
  // D-216: the piles of the cards looked at (Expressive Iteration): the hand, then the bottom of the library; the rest is exiled.
  if (decision.purpose === 'lookSplit') {
    return decision.to === 'bottom'
      ? 'Put on the bottom'
      : decision.to === 'top'
        ? 'Put on top'
        : 'Put into hand';
  }
  if (decision.purpose === 'exile') return 'Exile';
  // D-139: put a card from the hand or graveyard onto the battlefield; take a looked-at card into the hand.
  // Death Toll deck (CR 205.2a): "exile any number of cards ... with four or more card types among them": the cards chosen go into exile.
  if (decision.purpose === 'move' && decision.minCardTypes !== undefined) {
    return chosen.length === 0 ? 'Exile none' : 'Exile';
  }
  if (decision.purpose === 'move') {
    const to = moveDestination(decision);
    return chosen.length === 0 ? (to === 'exile' ? 'Exile none' : 'Put none') : MOVE_CONFIRM[to];
  }
  if (decision.purpose === 'lookTake') {
    // CR 702.75a: Hideaway exiles the card it must take; "put it onto the battlefield" may take none.
    if (to === 'exileFaceDown') return 'Exile face down';
    // Durnan of the Yawning Portal: "You may exile a creature card from among them".
    if (to === 'exile') return chosen.length === 0 ? 'Exile none' : 'Exile';
    if (to === 'top') return 'Put on top';
    if (to === 'graveyard') return chosen.length === 0 ? 'Leave on top' : 'Put into graveyard';
    // Fisher's Talent (CR 701.20a): the card is only shown and stays on top of the library.
    if (to === 'reveal') return chosen.length === 0 ? "Don't reveal" : 'Reveal';
    // CR 701.62a: manifest dread manifests the one card it must take.
    if (to === 'manifest') return 'Manifest';
    if (to === 'battlefield') return chosen.length === 0 ? 'Put none' : 'Put onto battlefield';
    return chosen.length === 0 ? 'Take none' : 'Put into hand';
  }
  return 'Discard';
}

const capital = (text: string): string => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

/**
 * True when the order of the picks is part of the answer and worth showing: a search gives its
 * first card to the first destination, a put on top puts the first card on top (D-091).
 */
export function pickOrderMatters(decision: Pick<ChooseCardsDecision, 'purpose' | 'max'>): boolean {
  return (
    (decision.purpose === 'search' ||
      decision.purpose === 'putOnTop' ||
      decision.purpose === 'discardToTop' ||
      decision.purpose === 'splice') &&
    decision.max > 1
  );
}

/** "1st from top" for a put on top, "1st" for a search: the order of one pick. */
export function pickOrderLabel(
  decision: Pick<ChooseCardsDecision, 'purpose'>,
  place: number,
): string {
  return decision.purpose === 'putOnTop' || decision.purpose === 'discardToTop'
    ? `${ordinal(place)} from top`
    : ordinal(place);
}

/** "a card", "2 cards", "up to 3 cards", "1 to 2 cards". */
export function cardsRange(min: number, max: number): string {
  if (min === max) return max === 1 ? 'a card' : plural(max, 'card');
  return min === 0 ? `up to ${plural(max, 'card')}` : `${min} to ${plural(max, 'card')}`;
}

/** "0 of up to 2 chosen", "1 of 2 chosen". */
export function foundCount(chosen: readonly ObjectId[], decision: Range): string {
  const { min, max } = decision;
  const of = min === max ? String(max) : min === 0 ? `up to ${max}` : `${min} to ${max}`;
  return `${chosen.length} of ${of} chosen`;
}

/** The bar's second line: how many are chosen, and that the order of the picks matters. */
export function foundDetail(decision: ChooseCardsDecision, chosen: readonly ObjectId[]): string {
  if (decision.orSingle !== undefined) {
    // D-139: "Discard two cards unless you discard an artifact card".
    return `${chosen.length} of ${decision.max} chosen. One card marked “${ALONE}” is enough by itself.`;
  }
  const count = foundCount(chosen, decision);
  // CR 205.2a: "with four or more card types among them": say how many card types the picks have so far, and that none is a way out.
  if (decision.minCardTypes !== undefined) {
    const types = new Set(chosen.flatMap((id) => decision.minCardTypes?.types[id] ?? []));
    return `${chosen.length} chosen, ${plural(types.size, 'card type')} among them (${decision.minCardTypes.count} needed). Confirm with none to decline.`;
  }
  // CR 701.59a: "collect evidence 8": say the total so far, and that none is a way out.
  if (decision.minTotalManaValue !== undefined) {
    return `${chosen.length} chosen, total mana value ${pickedValue(chosen, decision.minTotalManaValue)} (${decision.minTotalManaValue.amount} needed). Confirm with none to decline.`;
  }
  // D-151 (CR 701.9): "Discard any number of cards": say what Confirm does with none chosen.
  if (decision.purpose === 'discard' && decision.min === 0) {
    return chosen.length === 0
      ? `${count}. Click cards to discard them, or Confirm to discard none.`
      : count;
  }
  // Library of Leng: none chosen is the plain discard.
  if (decision.purpose === 'discardToTop' && chosen.length === 0) {
    return `${count}. Click cards to put them on top of your library, or Confirm to put none there.`;
  }
  if (!pickOrderMatters(decision)) return count;
  if (decision.purpose === 'splice') {
    return `${count}. The order you pick them in matters: the first you pick happens first, after the spell's own text.`;
  }
  return decision.purpose === 'putOnTop' || decision.purpose === 'discardToTop'
    ? `${count}. The order you pick them in matters: the first you pick ends on top of your library.`
    : `${count}. The order you pick them in matters: the first goes to the first place named.`;
}

/**
 * The badge on a card of the board (a hand card to discard or to put on top): the order of the pick
 * for a search or a put on top of several ("1st from top"), "Discard" for a discard, where the
 * order means nothing.
 */
export function foundBadge(
  decision: Pick<ChooseCardsDecision, 'purpose' | 'max'> &
    Partial<Pick<ChooseCardsDecision, 'prompt' | 'to' | 'minCardTypes' | 'pilesLeft'>>,
  chosen: readonly ObjectId[],
  id: ObjectId,
  to: TakeTo = 'hand',
): string | null {
  const at = chosen.indexOf(id);
  if (at === -1) return null;
  if (decision.purpose === 'cast') return capital(castVerb({ prompt: decision.prompt ?? '' }));
  if (decision.purpose === 'discard') return 'Discard';
  if (decision.purpose === 'splice') return 'Splice';
  if (decision.purpose === 'behold') return 'Behold';
  if (decision.purpose === 'reveal') return 'Reveal';
  if (decision.purpose === 'split') return 'To the bottom';
  if (decision.purpose === 'copy') return 'Copy';
  if (decision.purpose === 'pair') return 'Chosen';
  if (decision.purpose === 'separate')
    return decision.pilesLeft === undefined ? 'Pile 1' : 'In pile';
  if (decision.purpose === 'handChoice' || decision.purpose === 'drawEmpty') return 'Chosen';
  if (decision.purpose === 'entersExile') return 'Exile';
  if (decision.purpose === 'entersDiscard') return 'Discard';
  if (decision.purpose === 'discardToTop') {
    return decision.max > 1 ? pickOrderLabel(decision, at + 1) : 'On top';
  }
  if (decision.purpose === 'openingExile') return 'Exile';
  if (decision.purpose === 'exile') return 'Exile';
  if (decision.purpose === 'move' && decision.minCardTypes !== undefined) return 'Exile';
  if (decision.purpose === 'move') {
    const to = moveDestination(decision);
    return MOVE_BADGE[to];
  }
  if (decision.purpose === 'lookTake') {
    if (to === 'graveyard') return 'Graveyard';
    return to === 'exileFaceDown'
      ? 'Exile'
      : to === 'manifest'
        ? 'Manifest'
        : to === 'reveal'
          ? 'Reveal'
          : to === 'battlefield' || to === 'top'
            ? 'Put'
            : 'Take';
  }
  if (decision.purpose === 'lookSplit') {
    return decision.to === 'bottom' ? 'Bottom' : decision.to === 'top' ? 'Top' : 'Hand';
  }
  if (decision.purpose === 'putOnTop') {
    return decision.max > 1 ? pickOrderLabel(decision, at + 1) : 'On top';
  }
  return decision.max > 1 ? ordinal(at + 1) : 'Found';
}

/**
 * The two piles of a separation as the picks stand (D-303, CR 700.3a, 700.3d): the cards clicked are pile 1, the others pile 2; either may be empty. Names in the order of
 * the cards given.
 */
export function pilesPreview(
  cards: readonly ObjectView[],
  chosen: readonly ObjectId[],
): { readonly first: readonly string[]; readonly second: readonly string[] } {
  return {
    first: cards.filter((o) => chosen.includes(o.id)).map((o) => o.name),
    second: cards.filter((o) => !chosen.includes(o.id)).map((o) => o.name),
  };
}

/** "Giant Spider, Sol Ring", or "no cards" for an empty pile. */
export function pileList(names: readonly string[]): string {
  return names.length === 0 ? 'no cards' : names.join(', ');
}

/** A row of the card list: cards with the same name are one row with a count. */
export interface CardGroup {
  readonly name: string;
  /** The ids of the copies, in the decision's order. */
  readonly ids: readonly ObjectId[];
  /** A copy to show the card's face data (cost, types, text). */
  readonly card: ObjectView;
}

/** Groups equal names, keeping the order of first appearance (the engine lists by name). */
export function groupCards(cards: readonly ObjectView[]): readonly CardGroup[] {
  const groups = new Map<string, { name: string; ids: ObjectId[]; card: ObjectView }>();
  for (const card of cards) {
    const group = groups.get(card.name);
    if (group === undefined) groups.set(card.name, { name: card.name, ids: [card.id], card });
    else group.ids.push(card.id);
  }
  return [...groups.values()];
}

/**
 * A click on a row. A row of one card toggles it. A row of several copies adds the next unchosen
 * copy while there is room, and once every copy (or the room) is used takes the last one back, so
 * one row can stand for "how many of this card".
 */
export function clickGroup(
  chosen: readonly ObjectId[],
  decision: Pick<ChooseCardsDecision, 'legal' | 'max'>,
  group: Pick<CardGroup, 'ids'>,
): readonly ObjectId[] {
  const picked = group.ids.filter((id) => chosen.includes(id));
  const last = picked[picked.length - 1];
  const next = group.ids.find((id) => !chosen.includes(id));
  const full = decision.max === 1 || next === undefined || chosen.length >= decision.max;
  const click = full ? (last ?? group.ids[0]) : next;
  return click === undefined ? chosen : toggleFound(chosen, decision, click);
}

/**
 * The cards the list shows: the viewer's matching library cards, the legal cards of the hand, or
 * the legal cards of the viewer's graveyard (the exile cost of Escape, D-124: the graveyard is
 * public, so the view has the cards).
 */
export function pickerCards(view: GameView, decision: ChooseCardsDecision): readonly ObjectView[] {
  // D-151 (CR 701.4a): a card of the hand to reveal, or a permanent you control to choose.
  if (decision.purpose === 'behold') {
    const { hand, battlefield } = beholdCards(view, decision);
    return [...hand, ...battlefield];
  }
  // CR 402.3: the legal cards of a hand that was looked at (another player's, "defending player's hand") are not in the viewer's hand, so the view lists them in `pendingCards`.
  const lookedHand = decision.zone === 'hand' && decision.looked !== undefined;
  if (decision.zone === 'hand' && !lookedHand) {
    const inHand = myHand(view).filter((o) => decision.legal.includes(o.id));
    // D-544: "a land card from your hand or graveyard": the legal cards of the graveyards are listed after those of the hand (a graveyard is public, CR 404.2).
    // CR 903.8, 408.1 (Next of Kin): "a creature card from your hand or from the command zone": the legal cards of the viewer's command zone are listed after those of the hand (public, CR 408.2).
    if (decision.alsoCommand === true) {
      return [
        ...inHand,
        ...view.seats.flatMap((seat) => seat.command).filter((o) => decision.legal.includes(o.id)),
      ];
    }
    if (decision.alsoGraveyard !== true) return inHand;
    const inGraveyard = view.seats
      .flatMap((seat) => seat.graveyard)
      .filter((o) => decision.legal.includes(o.id));
    return [...inHand, ...inGraveyard];
  }
  if (decision.zone === 'graveyard') {
    // D-272: the cards may be in the graveyard of another player ("a creature card in an opponent's graveyard"); every graveyard is public (CR 404.2).
    return view.seats
      .flatMap((seat) => seat.graveyard)
      .filter((o) => decision.legal.includes(o.id));
  }
  // D-145: a card to cast or play from exile (Hideaway's card, face down; the view shows it to the player who may look at it).
  if (decision.zone === 'exile') return view.exile.filter((o) => decision.legal.includes(o.id));
  // The library cards come only with the viewer's own pending chooseCards (engine view.ts); never
  // read them for any other decision.
  const own = view.pending?.kind === 'chooseCards' && view.pending.id === decision.id;
  return own ? (view.pendingCards ?? []) : [];
}

/**
 * The legal cards of a Behold, in the two places they are (D-151, CR 701.4a): the cards of the viewer's hand, which are revealed, and
 * the permanents they control, which are only chosen. `zone` of the decision says only `hand`; the cards themselves tell.
 */
export function beholdCards(
  view: GameView,
  decision: Pick<ChooseCardsDecision, 'legal'>,
): { readonly hand: readonly ObjectView[]; readonly battlefield: readonly ObjectView[] } {
  return {
    hand: myHand(view).filter((o) => decision.legal.includes(o.id)),
    battlefield: view.battlefield.filter((o) => decision.legal.includes(o.id)),
  };
}

/** The `behold` effect of the ability on the stack: what is beheld. Null for a spell (the view has no effect for it). */
function beholdEffect(
  decision: Pick<ChooseCardsDecision, 'source'>,
  index: Index,
): Extract<Effect, { kind: 'behold' }> | null {
  return sourceEffect(decision, index, 'behold');
}

/**
 * "Behold a Dragon (X's ability)." (D-151, CR 701.4a): what is beheld is read from the ability on the stack; without it the engine's own
 * words are kept. The long form of the rule is the line of the panel (`beholdHelp`), so the bar stays short.
 */
function beholdPrompt(decision: ChooseCardsDecision, index: Index): string {
  const effect = beholdEffect(decision, index);
  const quality = effect === null ? null : beholdQuality(effect.filter);
  const source = stackName(index, decision.source);
  return quality === null
    ? `${decision.prompt.replace(/\.$/, '')} (${source}).`
    : `Behold ${quality} (${source}).`;
}

/**
 * "Reveal a Dragon card from your hand or choose a Dragon you control on the battlefield." (CR 701.4a): the rule of Behold with what is
 * beheld, the line of the panel; the generic words when the view does not show the ability.
 */
export function beholdHelp(decision: ChooseCardsDecision, index: Index): string {
  const effect = beholdEffect(decision, index);
  const reminder = effect === null ? null : beholdReminder(effect.filter);
  return reminder === null
    ? 'Choose one: a card of your hand to reveal, or a permanent you control.'
    : `${reminder}.`;
}

/** What the opponent is doing for each `waitingOn` purpose; none of it names a card. */
const WAITING_WORDS: Readonly<Record<NonNullable<GameView['waitingOn']>['purpose'], string>> = {
  search: 'searching their library',
  discard: 'discarding',
  putOnTop: 'putting cards from their hand on top of their library',
  scry: 'scrying',
  surveil: 'surveilling',
  reorder: 'putting the top cards of their library back in an order',
  redraw: 'looking at the top cards of their library',
  // CR 401.4 (D-324): the cards a look did not take go on the bottom of the library in an order their owner chooses.
  bottom: 'putting cards on the bottom of their library in an order',
  exile: 'choosing cards to exile from their graveyard',
  additionalExile: 'choosing cards to exile for a spell cost',
  move: 'choosing cards to put onto the battlefield',
  lookTake: 'choosing among the top cards of their library',
  lookSplit: 'sorting the top cards of their library',
  cast: 'choosing a card to cast or play without paying its mana cost',
  behold: 'beholding',
  // CR 702.47a (Splice): the cards revealed are shown by the event, so the words name none.
  splice: 'choosing cards to splice onto a spell they are casting',
  reveal: 'choosing a card to reveal',
  split: 'choosing one of the exiled cards',
  copy: 'choosing a card to become a copy of',
  pair: 'choosing a card in a graveyard',
  // CR 700.3 (D-303): separating revealed cards into two piles, and choosing one of the piles.
  separate: 'separating the revealed cards into two piles',
  pile: 'choosing one of two piles of cards',
  // CR 608.2d (D-660): an opponent chooses one of the cards exiled.
  opponentChoice: 'choosing one of the exiled cards',
  // CR 702.24a (Jötun Grunt).
  graveyardUpkeep: 'choosing cards from a graveyard to pay an upkeep cost',
  // CR 608.2d, 402.3 (Extract Brain): cards of their own hand another player will look at and may cast.
  handChoice: 'choosing cards from their hand',
  // CR 614.11 (Out of the Tombs): a creature card of their graveyard returns in place of a draw from an empty library.
  drawEmpty: 'choosing a creature card to return in place of a draw',
  // CR 607.2a (Living Lore): an instant or sorcery card of their graveyard is exiled as the creature enters.
  entersExile: 'choosing a card of their graveyard to exile',
  // CR 614.12, 701.9 (Mox Diamond): a land card of their hand may be discarded as the artifact would enter.
  entersDiscard: 'choosing whether to discard a card for a permanent to enter',
  discardToTop: 'choosing whether discarded cards go on top of their library',
  openingExile: 'choosing a card to exile from the opening hand',
};

/**
 * What the seat that is not choosing shows: only that the opponent is searching, discarding,
 * putting cards on top, scrying, surveilling or reordering, and the spell or ability behind it.
 * Reads `waitingOn`, which names no card and no zone.
 */
export function waitingText(view: GameView): string | null {
  const w = view.waitingOn;
  if (w === undefined) return null;
  const what = WAITING_WORDS[w.purpose];
  // The one who chooses is never the viewer; a view that says so anyway keeps the plain word.
  const who =
    w.seat === view.viewer ? 'Opponent' : seatNameOf(w.seat, view.viewer, view.seats.length);
  const source = w.sourceName === '' ? '' : ` (${w.sourceName})`;
  // CR 723.2 (Opposition Agent): the one who chooses controls the player whose library is searched.
  if (w.onBehalfOf !== undefined && w.purpose === 'search') {
    const whose =
      w.onBehalfOf === view.viewer
        ? 'your library for you'
        : `${possessiveOf(w.onBehalfOf, view.viewer, view.seats.length)} library`;
    return `${who} is searching ${whose}${source}.`;
  }
  return `${who} is ${what}${source}.`;
}

/**
 * The discard of Ward's cost ("Ward—Discard a card", D-095): the payer already accepted, so the
 * question has no `forCost` and no cancel. It is told from an effect's discard by its source, the
 * Ward trigger on the stack (a triggered ability that counters its trigger subject unless a cost is
 * paid). The spell that is countered unless the cost is paid is the one stack object that targeted
 * the warded permanent; when the view does not pin it down, the prompt says "that spell".
 */
function wardDiscard(
  decision: Pick<ChooseCardsDecision, 'purpose' | 'source' | 'forCost'>,
  index: Index,
): { readonly cost: readonly Cost[]; readonly subject: string } | null {
  if (decision.purpose !== 'discard' || decision.forCost === true) return null;
  const source = index.get(decision.source);
  const ability = source?.ability;
  if (source === undefined || ability?.kind !== 'triggered') return null;
  if (ability.effect.kind !== 'counterUnlessPays') return null;
  if (ability.effect.objects.kind !== 'triggerSubject') return null;
  const warded = source.abilitySource;
  const subjects = [...index.values()].filter(
    (o) =>
      o.zone === 'stack' &&
      o.id !== source.id &&
      o.abilitySource === undefined &&
      o.targets.some((t) => t.kind === 'object' && t.id === warded),
  );
  const only = subjects.length === 1 ? subjects[0] : undefined;
  return {
    cost: ability.effect.cost,
    subject: only === undefined ? 'that spell' : stackName(index, only.id),
  };
}

/**
 * The discard of an "unless that player discards a card" cost (`unlessPays`, D-111): the payer accepted
 * already, so the question has no `forCost`. Told from an effect's discard by its source, the ability on
 * the stack whose effect is an `unlessPays` with a discard cost. When the effect that happens on a
 * decline is itself a discard the two questions look alike and the engine's prompt is kept.
 */
function unlessDiscardPrompt(
  decision: Pick<ChooseCardsDecision, 'purpose' | 'source' | 'forCost' | 'seat'>,
  index: Index,
  seatCount = 2,
): string | null {
  if (decision.purpose !== 'discard' || decision.forCost === true) return null;
  const source = index.get(decision.source);
  const unless = source?.ability === undefined ? null : findUnless(source.ability.effect);
  if (source === undefined || unless === null) return null;
  if (!unless.cost.some((c) => c.kind === 'discard') || unless.effect.kind === 'discard') {
    return null;
  }
  return unlessPaysPrompt(unless.cost, { ...decision, sourceName: source.name }, index, seatCount);
}

/** CR 702.47a (Splice): the cards of the hand revealed and spliced onto the Arcane spell being cast, their text after the spell's own, in the order picked. */
function splicePrompt(decision: ChooseCardsDecision, index: Index): string {
  return `Splice cards from your hand onto ${nameOf(index, decision.source)}, in the order their text happens`;
}

/**
 * The words of a hand discard's question. The engine's own prompt ("Discard a card.") says nothing
 * of why, so a cost says it: "Discard a card as an additional cost to cast X." for a spell,
 * "Discard a card to pay for X's ability." for an activation (both `forCost`, with a Cancel that
 * takes the whole cast back), and Ward's discard is worded like its payment, "Discard a card or X is
 * countered?". Anything else keeps the engine's prompt.
 */
export function cardsPrompt(decision: ChooseCardsDecision, index: Index, seatCount = 2): string {
  if (decision.purpose === 'exile') return exilePrompt(decision, index);
  if (decision.purpose === 'behold') return beholdPrompt(decision, index);
  if (decision.purpose === 'move') return movePrompt(decision, index);
  if (decision.purpose === 'lookTake') return lookTakePrompt(decision, index);
  if (decision.purpose === 'cast') return castPrompt(decision, index);
  if (decision.purpose === 'splice') return splicePrompt(decision, index);
  if (decision.orSingle !== undefined) return discardUnlessPrompt(decision, index);
  if (decision.purpose !== 'discard') return decision.prompt;
  const ward = wardDiscard(decision, index);
  if (ward !== null) return wardPrompt(ward.cost, ward.subject);
  const unless = unlessDiscardPrompt(decision, index, seatCount);
  if (unless !== null) return unless;
  // D-151 (CR 701.9): "Discard any number of cards", none is an answer.
  if (decision.forCost !== true) return anyNumberPrompt(decision, index) ?? decision.prompt;
  const source = index.get(decision.source);
  const base = decision.prompt.replace(/\.$/, '');
  if (source === undefined) return decision.prompt;
  return source.abilitySource === undefined
    ? `${base} as an additional cost to cast ${nameOf(index, decision.source)}.`
    : `${base} to pay for ${stackName(index, decision.source)}.`;
}

/**
 * "Discard any number of cards (X's ability)." (D-151, CR 701.9): a discard with no minimum, from the effect on the stack; null for
 * any other discard.
 */
function anyNumberPrompt(decision: ChooseCardsDecision, index: Index): string | null {
  if (decision.purpose !== 'discard' || decision.min !== 0) return null;
  return `Discard any number of cards (${stackName(index, decision.source)}).`;
}

/**
 * The exile cost of Escape (CR 702.138a, D-124): "Exile 5 other cards from your graveyard to cast
 * X." The count is the decision's, never the card's text; without the spell in the view the
 * engine's own prompt is kept.
 */
function exilePrompt(decision: ChooseCardsDecision, index: Index): string {
  const source = index.get(decision.source);
  if (source === undefined) return decision.prompt;
  return `Exile ${plural(decision.max, 'other card')} from your graveyard to cast ${source.name}.`;
}

/** The effect of a kind in the ability on the stack the decision comes from; null for a spell (the view has none). */
function sourceEffect<K extends Effect['kind']>(
  decision: Pick<ChooseCardsDecision, 'source'>,
  index: Index,
  kind: K,
): Extract<Effect, { kind: K }> | null {
  const effect = index.get(decision.source)?.ability?.effect;
  return effect === undefined ? null : findEffect(effect, kind);
}

/**
 * "Discard two cards, or one artifact card instead, for X." (D-139): the kind of card that will do alone is read from
 * the ability on the stack; a spell's effect is not in the view, so its cards are marked instead ("enough alone").
 */
function discardUnlessPrompt(decision: ChooseCardsDecision, index: Index): string {
  const effect = sourceEffect(decision, index, 'discard');
  const card = effect?.unless === undefined ? null : cardNoun(effect.unless);
  const alone = card ?? `one card marked “${ALONE}”`;
  return `Discard ${plural(decision.max, 'card')}, or ${alone} instead, for ${stackName(index, decision.source)}.`;
}

/**
 * "You may put an artifact card from your hand onto the battlefield (X's ability)." (D-139): the words of the ability on
 * the stack, or the engine's own words with the source when the view does not show them.
 */
function movePrompt(decision: ChooseCardsDecision, index: Index): string {
  // An ability with two moves of cards (Winter: the exile, then the permanent put onto the battlefield from among the cards exiled) has a question for each: the one that
  // chooses among the cards of the zone the decision is about.
  const onStack = index.get(decision.source)?.ability?.effect;
  const moves = onStack === undefined ? [] : findEffects(onStack, 'moveToZone');
  const effect =
    moves.find((m) => m.objects.kind === 'choose' && m.objects.filter.zone === decision.zone) ??
    sourceEffect(decision, index, 'moveToZone');
  const words = effect === null ? null : chosenCardMoveText(effect);
  const base = words ?? decision.prompt.replace(/\.$/, '');
  return `${base} (${stackName(index, decision.source)}).`;
}

/**
 * "Look at the top six cards of your library. You may reveal an artifact card from among them and put it into your hand.
 * Put the rest on the bottom of your library in a random order (X's ability)." (D-139): the filter is read from the
 * ability on the stack, the count is the cards really looked at; for a spell the engine's words are kept.
 */
function lookTakePrompt(decision: ChooseCardsDecision, index: Index): string {
  const effect = sourceEffect(decision, index, 'lookAtTop');
  const looked = decision.looked?.length ?? decision.legal.length;
  const words =
    effect === null ? null : lookAtTopText({ ...effect, count: looked }, (a) => String(a));
  const base = words ?? decision.prompt.replace(/\.$/, '');
  return `${base} (${stackName(index, decision.source)}).`;
}

/**
 * "You may cast a spell with mana value 5 or less from your hand without paying its mana cost (X's ability)." (D-145, CR 608.2g):
 * the words of the `castFree` of the ability on the stack, or the engine's own words when the view does not show it (a spell's
 * effect is not in the view).
 */
function castPrompt(decision: ChooseCardsDecision, index: Index): string {
  const effect = sourceEffect(decision, index, 'castFree');
  const words = effect === null ? null : castFreeText(effect);
  const base = words ?? decision.prompt.replace(/\.$/, '');
  return `${base} (${stackName(index, decision.source)}).`;
}

/** The title of the picker panel: "Exile to cast X", "Discard to cast X", "Discard to pay for X's ability", or the default. */
export function discardTitle(decision: ChooseCardsDecision, index: Index): string {
  if (decision.purpose === 'move' && decision.minCardTypes !== undefined) {
    return `Exile cards for ${nameOf(index, decision.source)}`;
  }
  if (decision.lookOnly === true) {
    return `Look at a card at random (${stackName(index, decision.source)})`;
  }
  if (decision.purpose === 'move') {
    return `${MOVE_TITLE[moveDestination(decision)]} for ${nameOf(index, decision.source)}`;
  }
  // D-303 (CR 700.3): the cards revealed by Fact or Fiction and its kind.
  if (decision.purpose === 'separate' && decision.pilesLeft !== undefined) {
    return `Make a pile of your permanents (${stackName(index, decision.source)})`;
  }
  if (decision.purpose === 'separate' && decision.zone === 'battlefield') {
    return `Separate the creatures you control into two piles (${stackName(index, decision.source)})`;
  }
  if (decision.purpose === 'separate') {
    return `Separate the ${decision.zone === 'exile' ? 'exiled' : 'revealed'} cards into two piles (${stackName(index, decision.source)})`;
  }
  // D-272: the two choices of Dawnbreak Reclaimer's ability.
  if (decision.purpose === 'pair') {
    return `Choose a card in a graveyard (${stackName(index, decision.source)})`;
  }
  if (decision.purpose === 'behold') {
    const effect = beholdEffect(decision, index);
    const quality = effect === null ? null : beholdQuality(effect.filter);
    return quality === null ? 'Behold' : `Behold ${quality}`;
  }
  if (decision.purpose === 'lookTake' || decision.purpose === 'lookSplit') {
    const looked = decision.looked?.length ?? decision.legal.length;
    return `Top ${plural(looked, 'card')} of your library`;
  }
  if (decision.purpose === 'splice') return `Splice onto ${nameOf(index, decision.source)}`;
  if (decision.purpose === 'cast') {
    const source = nameOf(index, decision.source);
    return castVerb(decision) === 'play' ? `Play for free: ${source}` : `Cast for free: ${source}`;
  }
  if (decision.purpose === 'exile') {
    const spell = index.get(decision.source);
    return spell === undefined ? 'Exile from your graveyard' : `Exile to cast ${spell.name}`;
  }
  if (decision.forCost !== true) return 'Discard from your hand';
  const source = index.get(decision.source);
  if (source === undefined) return 'Discard from your hand';
  return source.abilitySource === undefined
    ? `Discard to cast ${source.name}`
    : `Discard to pay for ${stackName(index, decision.source)}`;
}
