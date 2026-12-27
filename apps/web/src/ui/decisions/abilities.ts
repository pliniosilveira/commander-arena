/**
 * Activated abilities at priority (CR 602): what clicking a card or permanent offers when the
 * engine lists `activate` options for it. One thing to do means doing it; several (cast or play
 * plus an ability, several abilities) mean a small menu, and the existing target and payment
 * flows take over once an item is chosen.
 */
import type { Action, ObjectId, PriorityDecision } from '@commander-arena/engine';
import { turnUpDetail, turnUpLabel } from '../../game/face-down-text';
import { specialActionDetail, specialActionLabel } from '../../game/later-text';
import { unlockDetail, unlockLabel } from '../../game/room-text';
import { activationLabel } from './ability-label';
import { castAction, castLabel } from './flashback';
import { type CastOption, castPlayOptions, faceLabel, playAction } from './layouts';
import { type Index, nameOf } from './lookup';
import { lifeCostOf, lifeNote, manaChoiceLabel } from './mana-choice';

/** One entry of the ability chooser. */
export interface MenuItem {
  readonly key: string;
  readonly label: string;
  /** A second line under the label: the cost and type line of a face (layouts.ts). */
  readonly detail?: string;
  readonly action: Action;
}

type ManaOption = Extract<PriorityDecision['options'][number], { kind: 'activateAbility' }>;

/** The action of a mana ability option: its color or, for a filter land, its combination (D-099). */
export function manaAction(
  source: ObjectId,
  o: ManaOption,
): Extract<Action, { kind: 'activateAbility' }> {
  return {
    kind: 'activateAbility',
    source,
    abilityIndex: o.abilityIndex,
    color: o.color,
    ...(o.combination === undefined ? {} : { combination: o.combination }),
    ...(o.extraColors === undefined ? {} : { extraColors: o.extraColors }),
    ...(o.sacrifice === undefined ? {} : { sacrifice: o.sacrifice }),
    ...(o.discard === undefined ? {} : { discard: o.discard }),
    ...(o.tapped === undefined ? {} : { tapped: o.tapped }),
    // CR 605.1a, 608.2d (Victory Chimes, Spectral Searchlight): the player the mana is for.
    ...(o.forPlayer === undefined ? {} : { forPlayer: o.forPlayer }),
    // CR 118.3, 122.1 (Mage-Ring Network): how many counters a cost "Remove any number of storage counters" removes.
    ...(o.removed === undefined ? {} : { removed: o.removed }),
    // CR 107.3 (Hazel of the Rootbloom): the permanents a cost "Tap X untapped tokens you control" taps.
    ...(o.tappedMany === undefined ? {} : { tappedMany: o.tappedMany }),
    // CR 107.3 (Springjack Pasture): the permanents a cost "Sacrifice X Goats" sacrifices.
    ...(o.sacrificedMany === undefined ? {} : { sacrificedMany: o.sacrificedMany }),
    // Food Chain (CR 605.3b): the permanent a cost "Exile a creature you control" exiles.
    ...(o.exiled === undefined ? {} : { exiled: o.exiled }),
  };
}

/** True when the decision has an `activate` option for this object. */
export function hasActivation(decision: PriorityDecision, id: ObjectId): boolean {
  return decision.options.some((o) => o.kind === 'activate' && o.object === id);
}

/** True when the decision lists a mana ability of this card while it is in the hand (CR 113.6b: "Exile this card from your hand: Add {R}."). */
export function hasHandManaAbility(
  decision: PriorityDecision,
  id: ObjectId,
  index?: Index,
): boolean {
  return (
    index?.get(id)?.zone === 'hand' &&
    decision.options.some((o) => o.kind === 'activateAbility' && o.source === id)
  );
}

/** True when the decision lists a special action (Suspend, Foretell: D-128; Plot) for this card in the hand. */
export function hasSpecialAction(decision: PriorityDecision, id: ObjectId): boolean {
  return decision.options.some(
    (o) =>
      (o.kind === 'suspend' ||
        o.kind === 'foretell' ||
        o.kind === 'plot' ||
        o.kind === 'turnFaceUp' ||
        o.kind === 'unlockDoor') &&
      o.object === id,
  );
}

/** One key for each cast option of a card: its face and its alternative cost tell them apart. */
export const castKey = (o: CastOption): string =>
  [
    'cast',
    ...(o.face === undefined ? [] : ['face', String(o.face)]),
    ...(o.fused === true ? ['fused'] : []),
    ...(o.alternative === undefined ? [] : [o.alternative]),
    ...(o.permanentType === undefined ? [] : [o.permanentType]),
  ].join('-');

/**
 * Everything a click on `id` may do, in the order the menu lists it: cast or play first, then the
 * activated abilities in the card's order, then mana abilities. `index` gives the card's name and
 * its abilities for the labels; without it a label falls back to the ability's number.
 */
export function menuItems(decision: PriorityDecision, id: ObjectId, index?: Index): MenuItem[] {
  const card = index?.get(id);
  const name = index === undefined ? 'it' : nameOf(index, id);
  const items: MenuItem[] = [];
  for (const o of castPlayOptions(decision, id)) {
    // An option that names a face of a multi-face card is one item per face, with the face's own
    // name, cost and type line (layouts.ts); anything else is worded from the card's name.
    const face = faceLabel(o, card);
    const detail = face === null ? {} : { detail: face.detail };
    if (o.kind === 'castSpell') {
      items.push({
        key: castKey(o),
        label: castLabel(o, card, name),
        ...detail,
        action: castAction(o),
      });
    } else {
      items.push({
        key: o.face === undefined ? 'play' : `play-face-${o.face}`,
        // D-151 (CR 305.1): a land an effect lets you play from exile says where it is.
        label: face?.label ?? `Play ${name}${card?.zone === 'exile' ? ' from exile' : ''}`,
        ...detail,
        action: playAction(o),
      });
    }
  }
  // The special actions of a card in the hand (CR 116.2f, 116.2h): "Suspend 2 — {1}{B}", "Foretell {2}".
  for (const o of decision.options) {
    if ((o.kind !== 'suspend' && o.kind !== 'foretell' && o.kind !== 'plot') || o.object !== id)
      continue;
    // CR 702.170a (Fblthp, Lost on the Range): a plot whose cost is the card's mana cost is an item of its own.
    const byManaCost = o.kind === 'plot' && o.byManaCost === true;
    items.push({
      key: byManaCost ? 'plot-mana-cost' : o.kind,
      label: specialActionLabel(o.kind, card, byManaCost),
      detail: specialActionDetail(o.kind, card),
      action: byManaCost
        ? { kind: 'plot', object: id, byManaCost: true }
        : { kind: o.kind, object: id },
    });
  }
  // CR 116.2b, 701.40b (D-310): turning a face-down permanent face up, "Turn face up {2}{G}": a special action of the permanent.
  for (const o of decision.options) {
    if (o.kind !== 'turnFaceUp' || o.object !== id) continue;
    items.push({
      key: 'turnFaceUp',
      label: turnUpLabel(card),
      detail: turnUpDetail(),
      action: { kind: 'turnFaceUp', object: id },
    });
  }
  // CR 709.5e (Room): unlocking a locked half, "Unlock Dim Oubliette {4}{B}": a special action of the permanent, one item for each half.
  for (const o of decision.options) {
    if (o.kind !== 'unlockDoor' || o.object !== id) continue;
    items.push({
      key: `unlock-${o.door}`,
      label: unlockLabel(card, o.door),
      detail: unlockDetail(),
      action: { kind: 'unlockDoor', object: id, door: o.door },
    });
  }
  for (const o of decision.options) {
    if (o.kind !== 'activate' || o.object !== id) continue;
    const entry = card?.activated?.find((a) => a.abilityIndex === o.abilityIndex);
    items.push({
      key: `activate-${o.abilityIndex}`,
      label: entry === undefined ? `Ability ${o.abilityIndex + 1}` : activationLabel(card, entry),
      action: { kind: 'activate', object: id, abilityIndex: o.abilityIndex },
    });
  }
  for (const o of decision.options) {
    if (o.kind !== 'activateAbility' || o.source !== id) continue;
    const life = lifeNote(lifeCostOf(card, o.color, o.combination));
    const base =
      o.color === null &&
      o.combination === undefined &&
      o.extraColors === undefined &&
      o.removed === undefined &&
      o.sacrificedMany === undefined &&
      o.forPlayer === undefined
        ? card?.zone === 'hand'
          ? // CR 113.6b: the cost is the card itself.
            `Exile ${name} from your hand for mana`
          : `Mana ability ${o.abilityIndex + 1}`
        : manaChoiceLabel(
            o.abilityIndex,
            o.color,
            o.combination,
            o.extraColors,
            o.removed,
            o.forPlayer,
          );
    // D-222: one item for each permanent a cost "Sacrifice a Spirit" may give up.
    // D-625: one item for each permanent a cost "Tap an untapped creature you control" may tap.
    const what =
      o.sacrificedMany !== undefined
        ? `${base}, sacrificing ${o.sacrificedMany.length} (${o.sacrificedMany.map((s) => (index === undefined ? 'it' : nameOf(index, s))).join(', ')})`
        : o.sacrifice !== undefined
          ? `${base}, sacrificing ${index === undefined ? 'it' : nameOf(index, o.sacrifice)}`
          : o.discard !== undefined
            ? `${base}, discarding ${index === undefined ? 'a card' : nameOf(index, o.discard)}`
            : o.tapped !== undefined
              ? `${base}, tapping ${index === undefined ? 'it' : nameOf(index, o.tapped)}`
              : o.exiled !== undefined
                ? `${base}, exiling ${o.exiled.map((e) => (index === undefined ? 'it' : nameOf(index, e))).join(' and ')}`
                : o.tappedMany !== undefined && o.combination === undefined
                  ? `${base}, tapping ${o.tappedMany.map((t) => (index === undefined ? 'it' : nameOf(index, t))).join(' and ')}`
                  : base;
    items.push({
      key: `mana-${o.abilityIndex}-${o.combination?.join('') ?? o.color ?? 'x'}${o.extraColors === undefined ? '' : `+${o.extraColors.join('')}`}${o.sacrifice === undefined ? '' : `-${o.sacrifice}`}${o.discard === undefined ? '' : `-d${o.discard}`}${o.tapped === undefined ? '' : `-t${o.tapped}`}${o.tappedMany === undefined ? '' : `-m${o.tappedMany.join('.')}`}${o.removed === undefined ? '' : `-r${o.removed}`}${o.sacrificedMany === undefined ? '' : `-x${o.sacrificedMany.length}`}${o.exiled === undefined ? '' : `-e${o.exiled.join('.')}`}${o.forPlayer === undefined ? '' : `-p${o.forPlayer}`}`,
      label: `${life === '' ? what : `${what} (${life.toLowerCase()})`}${o.discardsHand === true ? ' (discard your hand)' : ''}`,
      action: manaAction(id, o),
    });
  }
  return items;
}
