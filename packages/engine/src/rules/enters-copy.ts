/**
 * "As this artifact enters, you may have it become a copy of any creature on the battlefield until end of turn, except it has haste." (CR 614.12, 707.9,
 * 707.2, D-151, D-225): the permanent a replacement effect `entersAsCopy` lets the entering permanent become a copy of, and the copy effect itself. A card
 * asks as it is moved to the battlefield (`zones.ts`); a token that is a copy of such a permanent asks as it is created (`enter-token.ts`), the same question.
 */

import type { Ability, ObjectFilter, Replacement, Zone } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import type { GameEvent } from '../state/events';
import { allocateTimestamp, patchObject, seatsInOrderAll } from '../state/ops';
import type { CopiableValues, GameObject, GameState } from '../state/types';
import { copiableValues, valuesToCopy } from './copiable';
import { alsoOnFlip, withCopyExceptions } from './copy-exceptions';
import { counterCountOn } from './counter-bonus';
import { counterBlocked } from './counter-prevention';
import { derive } from './derive';
import { layoutParts } from './layouts';
import { copyReflexive } from './reflexive-trigger';
import { matchesFilter } from './select';
import { textValuesOf } from './text-change';

export type CopyRule = Extract<Replacement, { kind: 'entersAsCopy' }>;

/** The zone what is copied is in: the battlefield, a graveyard, or exile (The Master, Formed Anew). */
export function copySourceZone(rule: CopyRule): Zone {
  if (rule.fromExile === true) return 'exile';
  return copiesFromGraveyard(rule) ? 'graveyard' : 'battlefield';
}

/**
 * CR 707.9a, 707.9b (Flesh Duplicate): vanishing as an exception of the copy, only when the permanent copied has none as it is now (its derived abilities, not only the printed ones).
 */
export function vanishingException(
  state: GameState,
  rule: Extract<Replacement, { kind: 'entersAsCopy' }>,
  original: GameObject,
): Ability[] {
  const count = rule.vanishingUnlessHas;
  if (count === undefined) return [];
  const has = derive(state, original).abilities.some(
    (a) => a.kind === 'keyword' && a.keyword.kind === 'vanishing',
  );
  return has ? [] : [{ kind: 'keyword', keyword: { kind: 'vanishing', count } }];
}

/** Whether what is copied is a card in a graveyard rather than a permanent on the battlefield (Federation Fleet: the controller's own; The Mimeoplasm: any). */
export function copiesFromGraveyard(rule: CopyRule): boolean {
  return rule.fromGraveyard === true || rule.exileTwoFromGraveyards !== undefined;
}

/**
 * The permanents on the battlefield (or, with `fromGraveyard`, the cards of the controller's graveyard; with `exileTwoFromGraveyards`, the cards of every graveyard, as long as there are
 * two of them) the entering permanent may become a copy of (`source` is the object that enters or, for a token, what creates it).
 */
export function copyCandidates(
  state: GameState,
  seat: SeatId,
  rule: CopyRule,
  source: ObjectId | null,
  isToken = false,
): ObjectId[] {
  // CR 202.3, 601.2h (Mockingbird): "mana value less than or equal to the amount of mana spent to cast ~": a token was not cast, so nothing was spent on it (`source` is what creates it).
  const what: ObjectFilter =
    isToken &&
    typeof rule.what.manaValueAtMost === 'object' &&
    rule.what.manaValueAtMost.kind === 'manaSpent'
      ? { ...rule.what, manaValueAtMost: 0 }
      : rule.what;
  // CR 614.12, 707.9, 700.4: "a copy of any creature card in your graveyard that was put there from the battlefield this turn": the cards of the graveyard of the controller.
  // CR 614.12, 707.9b (The Mimeoplasm): "exile two creature cards from graveyards": the cards of every graveyard, in turn order from the controller's.
  const pool =
    rule.exileTwoFromGraveyards !== undefined
      ? seatsInOrderAll(state, seat).flatMap((s) => state.seats[s]?.graveyard ?? [])
      : rule.fromExile === true
        ? state.exile
        : rule.fromGraveyard === true
          ? // CR 404.1 (Voq, Torchbearer, issue 77): "a creature card in a graveyard": every player's graveyard, in turn order from the controller's.
            rule.anyGraveyard === true
            ? seatsInOrderAll(state, seat).flatMap((s) => state.seats[s]?.graveyard ?? [])
            : (state.seats[seat]?.graveyard ?? [])
          : state.battlefield;
  const zone = copySourceZone(rule);
  const found = pool.filter((id) => {
    const candidate = state.objects[id];
    return (
      candidate !== undefined &&
      matchesFilter(state, candidate, { ...what, zone }, { controller: seat, source })
    );
  });
  // "You can't choose to exile just one creature card": with fewer than two such cards nothing is asked and the permanent enters as itself.
  return rule.exileTwoFromGraveyards !== undefined && found.length < 2 ? [] : found;
}

/** The cards that may be the other one of The Mimeoplasm's two, once `copied` is the one it copies: every candidate but it. */
export function copyPairOthers(
  state: GameState,
  seat: SeatId,
  rule: CopyRule,
  copied: ObjectId,
  source: ObjectId | null,
): ObjectId[] {
  return copyCandidates(state, seat, rule, source).filter((id) => id !== copied);
}

/**
 * "As ~ enters, you may exchange his text box and another creature's" (CR 612.5, 614.12a): `entering` gets the rules text of `other` and `other` that of `entering`, two layer 3 effects
 * with their own timestamps (CR 613.7b) that each last as long as its permanent does.
 */
function exchangeTextAsItEnters(
  state: GameState,
  entering: ObjectId,
  other: ObjectId,
): { state: GameState; events: GameEvent[]; counterEvents: GameEvent[] } {
  const mine = state.objects[entering];
  const theirs = state.objects[other];
  if (mine === undefined || theirs === undefined || entering === other) {
    return { state, events: [], counterEvents: [] };
  }
  const give = [
    [entering, textValuesOf(state, theirs).abilities],
    [other, textValuesOf(state, mine).abilities],
  ] as const;
  let next = state;
  for (const [id, abilities] of give) {
    const [timestamp, stamped] = allocateTimestamp(next);
    next = {
      ...stamped,
      continuousEffects: [
        ...stamped.continuousEffects,
        {
          id: `ce${timestamp}`,
          timestamp,
          objects: [id],
          until: 'permanent',
          change: { kind: 'exchangedText', abilities },
        },
      ],
    };
  }
  return { state: next, events: [], counterEvents: [] };
}

/**
 * The permanent `entering` (already on the battlefield) becomes a copy of `copied` as it enters: a copy effect of the duration the rule says, with the
 * copiable values of `copied` as they are now (CR 707.2: not counters or damage) and the keyword abilities the exception adds (CR 707.9b); and, for a copy of a
 * planeswalker, the loyalty counters it enters with (CR 306.5b). Returns the events of the copy and of the counters (`counterEvents`, reported later).
 * `asTurnedUp` (CR 708.11, Vesuvan Shapeshifter): the permanent did not enter, it is turned face up as the copy: it has no loyalty counters to enter with.
 */
export function becomeCopyAsItEnters(
  state: GameState,
  entering: ObjectId,
  rule: CopyRule,
  copied: ObjectId,
  controller: SeatId,
  embalmed = false,
  asTurnedUp = false,
): { state: GameState; events: GameEvent[]; counterEvents: GameEvent[] } {
  const original = state.objects[copied];
  if (original === undefined || original.zone !== copySourceZone(rule)) {
    return { state, events: [], counterEvents: [] };
  }
  if (rule.exchangeTextBox === true) return exchangeTextAsItEnters(state, entering, copied);
  // CR 707.9b, 702.128b: "except if this creature was embalmed, the token has no mana cost, it's white, ...": exceptions only an embalmed token has.
  const copiedValues = valuesToCopy(state, original);
  const withEmbalm =
    embalmed && rule.ifEmbalmed !== undefined
      ? withCopyExceptions(copiedValues, rule.ifEmbalmed)
      : copiedValues;
  // CR 707.9b (issue 103): "except it's a Dragon in addition to its other types": the creature types of the exception are part of the copiable values.
  // CR 707.9b, 205.1b (Phyrexian Metamorph): "except it's an artifact in addition to its other types": the card types of the exception are part of the copiable values too.
  const excepted =
    rule.addSubtypes === undefined &&
    rule.addTypes === undefined &&
    rule.setTypes === undefined &&
    rule.notLegendary !== true
      ? withEmbalm
      : withCopyExceptions(withEmbalm, {
          ...(rule.addSubtypes === undefined ? {} : { addSubtypes: rule.addSubtypes }),
          ...(rule.addTypes === undefined ? {} : { addTypes: rule.addTypes }),
          // CR 707.9b, 205.1a (Imposter Mech): "except it's a Vehicle artifact ... and it loses all other card types".
          ...(rule.setTypes === undefined ? {} : { setTypes: rule.setTypes }),
          // CR 707.9b, 205.4a (Spark Double): "except it isn't legendary".
          ...(rule.notLegendary === true ? { notLegendary: true as const } : {}),
        });
  // CR 707.9a, 707.9b, 205.4a: "except her name is ~ and she's a legendary Trill in addition to her other types": the name the card has itself, and the supertypes added.
  const own = rule.keepName === true ? state.objects[entering] : undefined;
  // CR 707.9a, 707.9b (Sakashima of a Thousand Faces): "except it has ~'s other abilities": the abilities the permanent has itself, but the one that lets it enter as a copy.
  const self = rule.keepsOwnAbilities === true ? state.objects[entering] : undefined;
  const kept =
    self === undefined
      ? []
      : copiableValues(state, self).abilities.filter(
          (a) => !(a.kind === 'replacement' && a.replacement?.kind === 'entersAsCopy'),
        );
  // CR 707.9b, 110.5c: what the exceptions give is part of the copiable values of both halves of a flip card (`alsoOnFlip`).
  const finish = (excepted: CopiableValues): CopiableValues => {
    const characteristics =
      rule.addSupertypes === undefined && own === undefined
        ? excepted.characteristics
        : {
            ...excepted.characteristics,
            ...(own === undefined ? {} : { name: copiableValues(state, own).characteristics.name }),
            supertypes: [
              ...excepted.characteristics.supertypes,
              ...(rule.addSupertypes ?? []).filter(
                (t) => !excepted.characteristics.supertypes.includes(t),
              ),
            ],
          };
    return {
      characteristics,
      abilities: [
        ...excepted.abilities,
        ...kept,
        ...(rule.gains ?? []).map((keyword) => ({ kind: 'keyword' as const, keyword })),
        // CR 707.9b (Moritte of the Frost): "if it's a creature, ... has changeling": only a copy that is a creature has the keywords.
        ...(characteristics.types.includes('creature')
          ? (rule.gainsIfCreature ?? []).map((keyword) => ({
              kind: 'keyword' as const,
              keyword,
            }))
          : []),
        // CR 707.9b (Mocking Doppelganger): "except it has \"...\"": the abilities of the exception are copiable values too.
        ...(rule.addStatics ?? []),
        // CR 707.9b (Machine God's Effigy): "except it has \"{T}: Add {U}.\"": activated and mana abilities of the exception, copiable values as well.
        ...(rule.addActivated ?? []),
        // CR 707.9b (Phantasmal Image): "except ... it has \"When this creature becomes the target ...\"": triggered abilities of the exception, copiable values as well.
        ...(rule.addTriggered ?? []),
        ...vanishingException(state, rule, original),
      ],
      ...layoutParts(excepted),
    };
  };
  const values = alsoOnFlip(excepted, finish);
  const [stamp, stamped] = allocateTimestamp(state);
  let next: GameState = {
    ...stamped,
    continuousEffects: [
      ...stamped.continuousEffects,
      {
        id: `ce${stamp}`,
        timestamp: stamp,
        objects: [entering],
        until:
          rule.duration === 'untilEndOfTurn'
            ? 'endOfTurn'
            : // CR 611.2a, 708.8 (Vesuvan Shapeshifter): "until ~ is turned face down".
              rule.untilTurnedFaceDown === true
              ? { kind: 'whileFaceUp', object: entering }
              : 'permanent',
        change: {
          kind: 'copy',
          copiedFrom: copied,
          ...(own === undefined || excepted.characteristics.name === ''
            ? {}
            : { copiedName: excepted.characteristics.name }),
          values,
        },
      },
    ],
  };
  const events: GameEvent[] = [
    {
      kind: 'enteredAsCopy',
      object: entering,
      copied,
      ...(asTurnedUp ? { asTurnedUp: true as const } : {}),
    },
  ];
  const counterEvents: GameEvent[] = [];
  // CR 306.5b (D-200): it enters as a planeswalker (a copy of one) with loyalty counters equal to the loyalty it copied.
  const copiedLoyalty = values.characteristics.loyalty;
  if (
    !asTurnedUp &&
    values.characteristics.types.includes('planeswalker') &&
    copiedLoyalty !== null
  ) {
    const obj = next.objects[entering];
    // D-380 (CR 122.6, 101.2): a planeswalker that can't have loyalty counters enters without them.
    const put =
      obj === undefined || counterBlocked(next, obj, 'loyalty')
        ? 0
        : counterCountOn(next, obj, 'loyalty', copiedLoyalty, controller);
    if (obj !== undefined && put > 0) {
      next = patchObject(next, entering, {
        counters: { ...obj.counters, loyalty: (obj.counters.loyalty ?? 0) + put },
      });
      counterEvents.push({
        kind: 'counterAdded',
        object: entering,
        counter: 'loyalty',
        count: put,
        by: controller,
      });
    }
  }
  // CR 603.12 (Wall of Stolen Identity): "When you do, ...": the reflexive ability is created as the permanent becomes the copy, and waits for the next time a player would receive priority.
  if (!asTurnedUp && rule.whenYouDo !== undefined) {
    next = {
      ...next,
      pendingTriggers: [
        ...next.pendingTriggers,
        copyReflexive(entering, controller, rule.whenYouDo, copied),
      ],
    };
  }
  return { state: next, events, counterEvents };
}
