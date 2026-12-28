/**
 * CasualAgent choices of cards from a zone (the `chooseCards` decision): what to find with a
 * library search and what to discard. Heuristics, deliberately simple.
 */

import {
  type Action,
  BASIC_LAND_TYPES,
  type ChooseCardsDecision,
  type Color,
  type GameView,
  type ObjectId,
  type ObjectView,
} from '@commander-arena/engine';
import { chooseCopyCard, chooseEscapeExile, chooseSplitExiled } from './casual-alt-costs';
import { chooseCardTypeCover } from './casual-card-types';
import { chooseCardsToLose } from './casual-choices';
import { chooseControlledSearch } from './casual-controlled-search';
import { chooseCostDiscard, isWardDiscard } from './casual-costs';
import { chooseDiscardToTop } from './casual-discard-top';
import { chooseAnyNumberToDiscard, chooseBehold } from './casual-dragons';
import { chooseEnteringDiscard } from './casual-enters-discard';
import { chooseEnteringExile } from './casual-enters-exile';
import { chooseEvidenceCover } from './casual-evidence';
import { chooseFreeCast } from './casual-free';
import { chooseMayGraveyard, choosePutOnTop } from './casual-library';
import { chooseLifePaidTake } from './casual-look-pay-life';
import { chooseLeastWorthCard } from './casual-pair';
import { chooseCardToSetAside, chooseSeparation } from './casual-piles';
import { chooseSplice } from './casual-splice';
import { findObject, isLand, manaValueOf } from './casual-view';

/** The colour of a basic land, from its land type (CR 305.6), or null for any other card. */
function basicLandColor(o: ObjectView): Color | null {
  if (!isLand(o) || !o.supertypes.includes('basic')) return null;
  for (const type of o.subtypes) {
    const color = BASIC_LAND_TYPES[type];
    if (color !== undefined) return color;
  }
  return null;
}

/** The colours of the basic land types among the lands the viewer controls. */
function coloursOwned(view: GameView): Set<Color> {
  const owned = new Set<Color>();
  for (const o of view.battlefield) {
    if (o.controller !== view.viewer || !isLand(o)) continue;
    for (const type of o.subtypes) {
      const color = BASIC_LAND_TYPES[type];
      if (color !== undefined) owned.add(color);
    }
  }
  return owned;
}

/**
 * "Up to two basic land cards that share a land type" (`shareLandType`, D-262): all the cards found must have one land type in common, so the agent picks a land type
 * first: the one with the most cards to find (up to what is allowed), and among those a colour it has no land of, else the first the engine lists.
 */
function chooseSharedLandType(
  d: ChooseCardsDecision,
  types: Readonly<Record<ObjectId, readonly string[]>>,
  owned: ReadonlySet<Color>,
): Action {
  const kinds = [...new Set(d.legal.flatMap((id) => types[id] ?? []))];
  let best: { cards: ObjectId[]; lacking: boolean } | null = null;
  for (const kind of kinds) {
    const cards = d.legal.filter((id) => (types[id] ?? []).includes(kind)).slice(0, d.max);
    const color = BASIC_LAND_TYPES[kind];
    const lacking = color !== undefined && !owned.has(color);
    if (
      best === null ||
      cards.length > best.cards.length ||
      (cards.length === best.cards.length && lacking && !best.lacking)
    ) {
      best = { cards, lacking };
    }
  }
  return { kind: 'chooseCards', objects: best === null ? [] : best.cards };
}

/**
 * CR 702.166b, 608.2g (Beseech the Mirror): a bargained spell may cast the card it finds, up to a mana value its text states, so the agent takes the nonland card of the highest mana
 * value within it. Null when the search is not of such a spell or no card fits (the ordinary choice then).
 */
function chooseForBargainedCast(
  view: GameView,
  d: ChooseCardsDecision,
  cards: ReadonlyMap<ObjectId, ObjectView>,
): Action | null {
  const spell = findObject(view, d.source);
  if (spell?.bargained !== true || d.max !== 1) return null;
  const stated = /mana value is (\d+) or less/u.exec(spell.oracleText ?? '')?.[1];
  if (stated === undefined) return null;
  const limit = Number(stated);
  let best: { id: ObjectId; value: number } | null = null;
  for (const id of d.legal) {
    const o = cards.get(id);
    if (o === undefined || isLand(o)) continue;
    const value = manaValueOf(o);
    if (value <= limit && (best === null || value > best.value)) best = { id, value };
  }
  return best === null ? null : { kind: 'chooseCards', objects: [best.id] };
}

/**
 * A search: find as many cards as allowed. A basic land of a colour the agent has no land of comes
 * first (and each colour counts once, so two Forests are not taken while Islands are missing);
 * otherwise the first card the engine lists. The answer is in the order found, which is the order
 * of the destinations.
 */
function chooseToFind(view: GameView, d: ChooseCardsDecision): Action {
  const cards = new Map<ObjectId, ObjectView>(
    (view.pendingCards ?? []).map((o) => [o.id, o] as const),
  );
  const owned = coloursOwned(view);
  const colorOf = (id: ObjectId): Color | null => {
    const o = cards.get(id);
    return o === undefined ? null : basicLandColor(o);
  };
  if (d.shareLandType !== undefined) return chooseSharedLandType(d, d.shareLandType, owned);
  // Gifts Ungiven: the opponent keeps the best cards found from the searcher's hand.
  if (d.searchPick === true) {
    const worth = (id: ObjectId): number => {
      const o = cards.get(id);
      return o === undefined || isLand(o) ? 0 : manaValueOf(o);
    };
    const best = d.legal.map((id, index) => ({ id, index, value: worth(id) }));
    // Intuition: the cards picked go to the searcher's hand, so the worst are given.
    const sign = d.searchPickToHand === true ? -1 : 1;
    best.sort((a, b) => sign * (b.value - a.value) || a.index - b.index);
    const taken = new Set(best.slice(0, d.max).map((c) => c.id));
    return { kind: 'chooseCards', objects: d.legal.filter((id) => taken.has(id)) };
  }
  // CR 608.2g (Sunforger): "cast that card without paying its mana cost": the card found is cast, so the one worth the most (the highest mana value; the first listed on a tie).
  if (d.castFound === true) {
    const worth = (id: ObjectId): number => {
      const o = cards.get(id);
      return o === undefined ? 0 : manaValueOf(o);
    };
    const best = d.legal.reduce<ObjectId | undefined>(
      (top, id) => (top === undefined || worth(id) > worth(top) ? id : top),
      undefined,
    );
    return { kind: 'chooseCards', objects: best === undefined ? [] : [best] };
  }
  const bargained = chooseForBargainedCast(view, d, cards);
  if (bargained !== null) return bargained;
  const remaining = [...d.legal];
  const found: ObjectId[] = [];
  const want = Math.min(d.max, remaining.length);
  while (found.length < want) {
    const lacking = remaining.findIndex((id) => {
      const color = colorOf(id);
      return color !== null && !owned.has(color);
    });
    const [id] = remaining.splice(lacking >= 0 ? lacking : 0, 1);
    if (id === undefined) break;
    found.push(id);
    const color = colorOf(id);
    if (color !== null) owned.add(color);
  }
  return { kind: 'chooseCards', objects: found };
}

/**
 * A discard: the highest mana value among the cards the agent cannot cast (more than its lands),
 * then, for what is still to discard, `chooseCardsToLose` (surplus lands, then the cheapest card
 * once every card left is within reach of the lands).
 */
function chooseToDiscard(view: GameView, d: ChooseCardsDecision): Action {
  const lands = view.battlefield.filter((o) => o.controller === view.viewer && isLand(o)).length;
  const uncastable = d.legal
    .map((id, index) => {
      const o = findObject(view, id);
      return { id, index, mv: o !== undefined && !isLand(o) ? manaValueOf(o) : 0 };
    })
    .filter((c) => c.mv > lands)
    .sort((a, b) => b.mv - a.mv || a.index - b.index);
  const first = uncastable.slice(0, d.min).map((c) => c.id);
  const left = d.min - first.length;
  let rest: ObjectId[] = [];
  if (left > 0) {
    const action = chooseCardsToLose(view, {
      kind: 'discard',
      id: d.id,
      seat: d.seat,
      count: left,
      hand: d.legal.filter((id) => !first.includes(id)),
    });
    rest = action.kind === 'chooseCards' ? [...action.objects] : [];
  }
  const chosen = new Set([...first, ...rest]);
  return { kind: 'chooseCards', objects: d.legal.filter((id) => chosen.has(id)) };
}

/**
 * "Discard a card unless you discard an artifact card" (`orSingle`, D-139): an answer is either exactly `max` cards or one single card
 * of `orSingle`. The agent gives up the one card it would lose first (`chooseCardsToLose`) when there is one to give.
 */
function chooseDiscardOrSingle(view: GameView, d: ChooseCardsDecision): Action {
  const alone = d.orSingle ?? [];
  const single = chooseCardsToLose(view, {
    kind: 'discard',
    id: d.id,
    seat: d.seat,
    count: 1,
    hand: alone,
  });
  if (single.kind === 'chooseCards' && single.objects.length === 1) return single;
  const first = alone[0];
  return { kind: 'chooseCards', objects: first === undefined ? [] : [first] };
}

/**
 * "Return any number of other creature cards with total power X or less" and "... total mana value 6 or less" (`move` with `maxTotalPower` or `maxTotalManaValue`, CR 208.1, 202.3):
 * the set of cards within the limit with the greatest total value (power, or mana value), more cards on a tie; cards worth nothing or less are free, so they are always taken.
 */
function chooseWithinTotal(
  d: ChooseCardsDecision,
  need: NonNullable<ChooseCardsDecision['maxTotalPower']>,
): Action {
  const value = (id: ObjectId): number => need.values[id] ?? 0;
  const free = d.legal.filter((id) => value(id) <= 0);
  let room = need.limit - free.reduce((n, id) => n + value(id), 0);
  const costly = d.legal.filter((id) => value(id) > 0 && value(id) <= room);
  // Best total reachable by the cards taken so far (a small knapsack over whole values: a graveyard holds few creatures).
  let best = new Map<number, ObjectId[]>([[0, []]]);
  for (const id of costly) {
    const next = new Map(best);
    for (const [total, taken] of best) {
      const sum = total + value(id);
      const had = next.get(sum);
      if (sum <= room && (had === undefined || had.length < taken.length + 1)) {
        next.set(sum, [...taken, id]);
      }
    }
    best = next;
  }
  room = Math.max(...best.keys());
  const picked = new Set([...free, ...(best.get(room) ?? [])]);
  const objects = d.legal.filter((id) => picked.has(id)).slice(0, Math.max(d.max, 0));
  return { kind: 'chooseCards', objects };
}

/**
 * "You may put an artifact card from your hand onto the battlefield" and "look at the top six cards, you may reveal an artifact card
 * from among them and put it into your hand" (`move` and `lookTake`, D-139): taking is a gain, so the agent takes as many as it may,
 * the most expensive first (a card costs nothing to put onto the battlefield, and the best of a few looked at is the one to keep).
 */
function chooseToTake(view: GameView, d: ChooseCardsDecision): Action {
  const seen = new Map<ObjectId, ObjectView>((view.pendingCards ?? []).map((o) => [o.id, o]));
  const mv = (id: ObjectId): number => {
    const o = seen.get(id) ?? findObject(view, id);
    return o === undefined ? 0 : manaValueOf(o);
  };
  // CR 202.3 (D-230): "any number of nonland permanent cards with total mana value 4 or less": the most expensive first while the total stays within the limit (a free
  // card, a mana value of 0, is always worth taking).
  if (d.totalManaValue !== undefined) {
    const limit = d.totalManaValue.limit;
    let total = 0;
    const taken: ObjectId[] = [];
    for (const card of d.legal
      .map((id, index) => ({ id, index, mv: d.totalManaValue?.values[id] ?? mv(id) }))
      .sort((a, b) => b.mv - a.mv || a.index - b.index)) {
      if (taken.length >= d.max || total + card.mv > limit) continue;
      taken.push(card.id);
      total += card.mv;
    }
    return { kind: 'chooseCards', objects: d.legal.filter((id) => taken.includes(id)) };
  }
  // CR 205.2a (Grime Gorger): "up to one card of each card type": the most expensive cards first, each one whose card types no card taken has.
  if (d.onePerCardType !== undefined) {
    const types = d.onePerCardType;
    const taken: ObjectId[] = [];
    const used = new Set<string>();
    for (const card of d.legal
      .map((id, index) => ({ id, index, mv: mv(id) }))
      .sort((a, b) => b.mv - a.mv || a.index - b.index)) {
      const own = types[card.id] ?? [];
      if (own.some((t) => used.has(t))) continue;
      for (const t of own) used.add(t);
      taken.push(card.id);
    }
    return { kind: 'chooseCards', objects: d.legal.filter((id) => taken.includes(id)) };
  }
  // CR 201.2b (Eerie Ultimatum): "any number of cards with different names": the most expensive card of each name.
  const names = d.distinctNames;
  const seenNames = new Set<string>();
  const ranked = d.legal
    .map((id, index) => ({ id, index, mv: mv(id) }))
    .sort((a, b) => b.mv - a.mv || a.index - b.index)
    .filter((c) => {
      if (names === undefined) return true;
      const name = names[c.id] ?? c.id;
      if (seenNames.has(name)) return false;
      seenNames.add(name);
      return true;
    })
    .slice(0, Math.max(d.min, Math.min(d.max, d.legal.length)))
    .map((c) => c.id);
  return { kind: 'chooseCards', objects: d.legal.filter((id) => ranked.includes(id)) };
}

/**
 * "Put one of them into your hand, put one of them on the bottom of your library, and exile one of them" (`lookSplit`, D-216): the best of the cards
 * looked at goes to the hand (a land while the agent has fewer than four, else the most expensive it can cast soon), the worst to the bottom, and
 * what is left is exiled for the turn, which the agent can play like any card of its hand. Deliberately simple, as the other choices.
 */
function chooseSplitPile(view: GameView, d: ChooseCardsDecision): Action {
  const seen = new Map<ObjectId, ObjectView>((view.pendingCards ?? []).map((o) => [o.id, o]));
  const lands = view.battlefield.filter((p) => p.controller === view.viewer && isLand(p)).length;
  const worth = (id: ObjectId): number => {
    const o = seen.get(id) ?? findObject(view, id);
    if (o === undefined) return 0;
    if (isLand(o)) return lands < 4 ? 100 : 1;
    return Math.min(manaValueOf(o), lands + 2);
  };
  const ranked = d.legal
    .map((id, index) => ({ id, index, worth: worth(id) }))
    .sort((a, b) =>
      d.to === 'bottom'
        ? a.worth - b.worth || a.index - b.index
        : b.worth - a.worth || a.index - b.index,
    )
    .slice(0, d.max)
    .map((c) => c.id);
  return { kind: 'chooseCards', objects: d.legal.filter((id) => ranked.includes(id)) };
}

export function chooseCardsFromZone(view: GameView, d: ChooseCardsDecision): Action {
  // CR 702.47a, 601.2b: the cards of the hand spliced onto the Arcane spell being cast.
  if (d.purpose === 'splice') return chooseSplice(view, d);
  // CR 723.2, 723.5 (Opposition Agent): the cards an opponent finds while the agent controls their search.
  if (d.purpose === 'search' && d.control === 'search') return chooseControlledSearch(view, d);
  if (d.purpose === 'putOnTop') return choosePutOnTop(view, d);
  // CR 118.8, 601.2b (Gorex, the Tombshell): "you may exile any number of creature cards from your graveyard" as the spell is cast: every one allowed, since each makes the spell cheaper and the
  // spell may have been listed as castable only because of them.
  if (d.purpose === 'additionalExile' && d.zone === 'graveyard') {
    return { kind: 'chooseCards', objects: d.legal.slice(0, d.max) };
  }
  // D-216: the piles of the cards looked at (Expressive Iteration).
  if (d.purpose === 'lookSplit') return chooseSplitPile(view, d);
  // D-303: the cards of pile 1 when the agent separates revealed cards into two piles (Fact or Fiction).
  if (d.purpose === 'separate') return chooseSeparation(view, d);
  // CR 608.2d (D-661): the card an opponent sets aside among the cards exiled (Plargg and Nassari).
  if (d.purpose === 'opponentChoice') return chooseCardToSetAside(view, d);
  // Jötun Grunt's upkeep: always paid, with an opponent's cards first so their graveyards shrink.
  if (d.purpose === 'graveyardUpkeep') {
    const theirs = d.legal.find((id) => findObject(view, id)?.owner !== view.viewer);
    const card = theirs ?? d.legal[0];
    return { kind: 'chooseCards', objects: card === undefined ? [] : [card] };
  }
  // CR 608.2d, 402.3 (Extract Brain): the cards of the agent's own hand an opponent will look at and may cast: the cards wanted least, as for a discard.
  if (d.purpose === 'handChoice') {
    // CR 701.20a (Vault 21: House Gambit): "reveal up to five cards from your hand": revealing costs nothing, so name as many as are allowed.
    if (d.reveal && d.min < d.max) return { kind: 'chooseCards', objects: d.legal.slice(0, d.max) };
    return chooseCostDiscard(view, d);
  }
  // CR 607.2a, 614.12 (Living Lore): the instant or sorcery card exiled as the creature enters: the highest mana value.
  if (d.purpose === 'entersExile') return chooseEnteringExile(view, d);
  // CR 103.6 (Gemstone Caverns): the card exiled from the hand once the land has begun the game on the battlefield: the card wanted least, as for a discard.
  if (d.purpose === 'openingExile') return chooseCostDiscard(view, d);
  // CR 614.12, 701.9 (Mox Diamond): the land card discarded as the artifact would enter, or none.
  if (d.purpose === 'entersDiscard') return chooseEnteringDiscard(view, d);
  // Library of Leng: which of the cards being discarded go on top of the library instead.
  if (d.purpose === 'discardToTop') return chooseDiscardToTop(view, d);
  // CR 701.4 (D-151): behold a Dragon; "discard any number of cards" (a discard with no minimum that is no cost).
  if (d.purpose === 'behold') return chooseBehold(view, d);
  if (d.purpose === 'discard' && d.min === 0 && d.forCost !== true && d.orSingle === undefined) {
    return chooseAnyNumberToDiscard(view, d);
  }
  // CR 208.1, 202.3: "any number of creature cards with total power X or less": the best total that fits.
  if (d.maxTotalPower !== undefined) return chooseWithinTotal(d, d.maxTotalPower);
  if (d.maxTotalManaValue !== undefined) return chooseWithinTotal(d, d.maxTotalManaValue);
  // CR 701.59a: "you may collect evidence 8": the cheapest set of graveyard cards that reaches the total mana value.
  if (d.minTotalManaValue !== undefined) return chooseEvidenceCover(d);
  // CR 205.2a: "any number of cards from your graveyard with four or more card types among them": the smallest set that reaches the minimum.
  if (d.minCardTypes !== undefined) return chooseCardTypeCover(view, d);
  // CR 119.4 (Moonlight Bargain): each card kept is paid for with life.
  if (d.purpose === 'lookTake' && d.lifePerCard !== undefined) {
    return chooseLifePaidTake(view, d, d.lifePerCard);
  }
  // "You may put it into your graveyard" (CR 608.2d): the card goes there unless it is one the agent wants to draw.
  if (d.toGraveyard === true) return chooseMayGraveyard(view, d);
  if (d.purpose === 'move' || d.purpose === 'lookTake' || d.purpose === 'drawEmpty') {
    return chooseToTake(view, d);
  }
  // CR 608.2g (D-145): a spell cast or a card played without paying its cost: always one, the best.
  if (d.purpose === 'cast') return chooseFreeCast(view, d);
  if (d.purpose === 'discard' && d.orSingle !== undefined && d.forCost !== true) {
    return chooseDiscardOrSingle(view, d);
  }
  // CR 702.138a (D-124): the other cards an escape cost exiles from the graveyard.
  if (d.purpose === 'exile') return chooseEscapeExile(view, d);
  // D-232: the card an opponent's ability puts on the bottom of its library (Coin of Fate): the one the agent least wants the other player to have.
  if (d.purpose === 'split') return chooseSplitExiled(view, d);
  // D-272: a creature card of a graveyard, which goes back to the other player (Dawnbreak Reclaimer): the one worth least.
  if (d.purpose === 'pair') return chooseLeastWorthCard(view, d);
  // D-232: the card a permanent becomes a copy of until end of turn (Spirit of Resilience).
  if (d.purpose === 'copy') return chooseCopyCard(view, d);
  // A discard paid as a cost (an additional cost, an ability's cost, Ward's): the card wanted least.
  if (d.purpose === 'discard' && (d.forCost === true || isWardDiscard(view, d))) {
    return chooseCostDiscard(view, d);
  }
  // CR 202.3: "any number of creature cards with total mana value 6 or less": the most expensive cards that fit, as for a take with a total.
  if (d.purpose === 'search' && d.totalManaValue !== undefined) return chooseToTake(view, d);
  return d.purpose === 'search' ? chooseToFind(view, d) : chooseToDiscard(view, d);
}
