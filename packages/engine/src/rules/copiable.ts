/**
 * Copiable values (CR 707.2) and copy effects (CR 613.2a, layer 1).
 *
 * The copiable values of an object are the characteristics and abilities derived from the text
 * printed on it (a card's face, or the definition a token was created with), as modified by copy
 * effects. Everything else is not copied: counters, damage, tapped status, attachments, and the
 * effects of other layers ("becomes a Frog", "+1/+1 until end of turn", "loses all abilities",
 * CR 707.2 and its Chimeric Staff example). `derive` starts from these values, so a copy effect is
 * the first thing applied to an object and everything else applies on top of it (CR 613.1).
 *
 * A `copy` effect on an object replaces all of its copiable values with the ones it carries; the
 * last by timestamp wins (CR 613.7). The values it carries were read when the effect began, so a
 * later change to the original does not reach the copy (CR 707.2b).
 */
import type { Ability } from '../ast/types';
import type { CardDefinition, CardFace } from '../cards/definition';
import type { ObjectId } from '../ids';
import { definitionOf, printedCard } from '../state/ops';
import type {
  CopiableValues,
  CopyKept,
  CopySpellExcept,
  GameObject,
  GameState,
  MergedComponent,
} from '../state/types';
import { effectsOn } from './derive-layers';
import { faceDownValuesOf, isFaceDown } from './face-down';
import { applyFlip, isFlipped } from './flip';
import {
  combinedValues,
  doorsOfDefinition,
  hasCombinedFaces,
  isRoomDefinition,
  valuesOfPrintedFace,
} from './layouts';
import { applyDoors } from './rooms';

const NOTHING: CopiableValues = {
  characteristics: {
    name: '',
    manaCost: null,
    supertypes: [],
    types: [],
    subtypes: [],
    colors: [],
    power: null,
    toughness: null,
    loyalty: null,
    defense: null,
    oracleText: '',
  },
  abilities: [],
};

const combined = new WeakMap<object, CopiableValues>();

/** CR 709.4: both halves of a split card together, made once per card definition. */
function combinedOf(def: CardDefinition): CopiableValues {
  let values = combined.get(def);
  if (values === undefined) {
    values = combinedValues(def);
    combined.set(def, values);
  }
  return values;
}

const faceValues = new WeakMap<object, CopiableValues>();

/**
 * The values a card face prints, made once per face: card definitions are never changed (the cache holds nothing the face does not determine). A half of a Room has the values
 * of that half and, as part of its copiable values, both halves (CR 709.5b: also on the stack). The top half of a flip card has, as part of its copiable values, the alternative half
 * (CR 710.1b, 707.2): the values of the card, whatever its status, which `applyFlip` picks from.
 */
function valuesOfFace(def: CardDefinition, face: CardFace): CopiableValues {
  let values = faceValues.get(face);
  if (values === undefined) {
    values = valuesOfPrintedFace(face);
    if (isRoomDefinition(def)) values = { ...values, doors: doorsOfDefinition(def) };
    const alternative = def.layout === 'flip' && face === def.faces[0] ? def.faces[1] : undefined;
    if (alternative !== undefined) {
      values = { ...values, flip: valuesOfPrintedFace(alternative) };
    }
    faceValues.set(face, values);
  }
  return values;
}

const tokenValues = new WeakMap<object, CopiableValues>();
const tokenBackValues = new WeakMap<object, CopiableValues>();

/** The values a token's definition gives it, made once per token definition (a token's definition is never changed). */
function valuesOfToken(token: NonNullable<GameObject['token']>, back = false): CopiableValues {
  // CR 111.10i, 712.8 (issue 81): the back face of a double-faced token, when it is turned over.
  if (back && token.back !== undefined) {
    let values = tokenBackValues.get(token);
    if (values === undefined) {
      values = { characteristics: token.back.characteristics, abilities: token.back.abilities };
      tokenBackValues.set(token, values);
    }
    return values;
  }
  let values = tokenValues.get(token);
  if (values === undefined) {
    values = {
      characteristics: token.characteristics,
      abilities: token.abilities,
      ...(token.doors === undefined ? {} : { doors: token.doors }),
      ...(token.flip === undefined ? {} : { flip: token.flip }),
    };
    tokenValues.set(token, values);
  }
  return values;
}

/**
 * What the object has printed on it: a card's face up, or a token's definition. A split card
 * outside the stack has both halves combined (CR 709.4); a double-faced card has the face that is
 * up, which is its front face anywhere but the stack and the battlefield (CR 712.8a, 712.8f), and
 * an Adventure card its normal face unless it is on the stack as an Adventure (CR 715.4).
 */
function printedValues(state: GameState, obj: GameObject): CopiableValues {
  if (obj.token) return valuesOfToken(obj.token, obj.face === 1);
  return printedCardValues(state, obj);
}

/** What the card of `obj` (the one its `card` or `copyOf` names) prints at the face `obj` has up. */
function printedCardValues(state: GameState, obj: GameObject): CopiableValues {
  // A copy of a spell has the printed values of the face it copies (CR 707.10, 707.2; D-129).
  const card = printedCard(obj);
  if (card === null) return NOTHING;
  const def = definitionOf(state, card);
  if (hasCombinedFaces(def, obj)) return combinedOf(def);
  const face = def.faces[obj.face]; // not fused: hasCombinedFaces has answered for a fused spell above
  if (!face) throw new Error(`Object ${obj.id} has no face ${obj.face}`);
  const values = valuesOfFace(def, face);
  const except = obj.stack?.copyExcept;
  return obj.copyOf !== undefined && except !== undefined ? withCopyExcept(values, except) : values;
}

/** CR 707.9b (Donal, Herald of Wings): the values of a copy of a spell with its exceptions, "a 1/1 Spirit in addition to its other types". */
function withCopyExcept(values: CopiableValues, except: CopySpellExcept): CopiableValues {
  const c = values.characteristics;
  const subtypes = [...c.subtypes];
  for (const t of except.addSubtypes ?? []) if (!subtypes.includes(t)) subtypes.push(t);
  return {
    ...values,
    characteristics: {
      ...c,
      subtypes,
      ...(except.notLegendary === true
        ? { supertypes: c.supertypes.filter((t) => t !== 'legendary') }
        : {}),
      ...(except.setPt === undefined
        ? {}
        : { power: except.setPt.power, toughness: except.setPt.toughness }),
    },
  };
}

/**
 * The copiable values of `obj` now (CR 707.2): printed, then copy effects in timestamp order. A
 * copy of a double-faced permanent uses the values of the face that is up (CR 707.8).
 */
export function copiableValues(state: GameState, obj: GameObject): CopiableValues {
  const flipped = isFlipped(obj);
  const doored = valuesBeforeCounters(state, obj, flipped);
  if (doored === null) return faceDownValuesOf(obj);
  const inPlay = obj.zone === 'battlefield' || obj.zone === 'phased';
  // CR 710.1b, 710.2, 707.3: a flipped permanent has the alternative half of the values it has, and what copies it does not: the status is the permanent's own (CR 110.5a, 707.2), so
  // it is read here and not in `valuesBeforeCounters`, which is what `valuesToCopy` gives (both halves, the top one up).
  const shown = flipped ? applyFlip(doored) : doored;
  return atSolved(
    atLevelBand(
      atStation(atLevel(shown, obj.level ?? 1), obj.counters.charge ?? 0),
      inPlay ? (obj.counters.level ?? 0) : 0,
    ),
    inPlay && obj.solved === true,
  );
}

/**
 * The values another object copies (CR 707.2): the copiable values of `obj` without what its own level, charge counters, level counters or solved designation gate. Those are not
 * copiable (CR 716.2b, 721.2, 711.2, 719.3b, 707.2): a copy has all the printed abilities, and which of them it has is read from its own level, counters and designation by
 * `copiableValues` of the copy.
 */
export function valuesToCopy(state: GameState, obj: GameObject): CopiableValues {
  return valuesBeforeCounters(state, obj) ?? faceDownValuesOf(obj);
}

/**
 * The printed values with the copy effects and the doors of a Room, before what a level, counters or a designation gate; null for a face-down permanent. `flipped` is for the
 * merged permanent that is flipped (CR 730.2h): its components use their alternative characteristics, which `mergedValues` does as it joins them.
 */
function valuesBeforeCounters(
  state: GameState,
  obj: GameObject,
  flipped = false,
): CopiableValues | null {
  const values =
    obj.merged !== undefined && obj.merged.length > 1
      ? mergedValues(state, obj, obj.merged, flipped)
      : copiedValues(state, obj, printedValues(state, obj));
  return inPlayValues(obj, values);
}

/** The values after the copy effects on `obj` have been applied to `printed` (layer 1, CR 613.2a), in timestamp order. */
function copiedValues(state: GameState, obj: GameObject, printed: CopiableValues): CopiableValues {
  let values = printed;
  for (const effect of effectsOn(state, obj.id)) {
    if (effect.change.kind === 'copy') values = effect.change.values;
  }
  return values;
}

/**
 * CR 730.2a, 702.140e, 613.7 (Mutate): the copiable values of a merged permanent. They start from what the component that was the permanent before any merge prints; then each copy
 * effect and each merge, in timestamp order, applies as a copiable effect (CR 730.2a: "a copiable effect whose timestamp is the time the objects merged"). A merge over replaces the
 * characteristics with those of the new component (CR 730.2a: only the topmost component's) and keeps the abilities of every component (CR 702.140e); a merge under keeps what the permanent
 * had and adds the abilities of the new component; a copy effect replaces everything it copies (CR 707.2), the abilities of the components too, as the copy effect is later. When the merged
 * permanent is `flipped`, each flip card among its components (and each flip card a copy effect copies) uses its alternative characteristics (CR 730.2h). Never stored.
 */
function mergedValues(
  state: GameState,
  obj: GameObject,
  parts: readonly MergedComponent[],
  flipped: boolean,
): CopiableValues {
  const base = parts.find((part) => part.mergedAt === undefined) ?? parts[parts.length - 1];
  let values =
    base === undefined ? NOTHING : flippedComponent(valuesOfComponent(state, obj, base), flipped);
  type Step =
    | { readonly at: number; readonly copy: CopiableValues }
    | { readonly at: number; readonly part: MergedComponent };
  const steps: Step[] = [];
  for (const effect of effectsOn(state, obj.id)) {
    if (effect.change.kind === 'copy') {
      steps.push({ at: effect.timestamp, copy: effect.change.values });
    }
  }
  for (const part of parts) {
    if (part.mergedAt !== undefined) steps.push({ at: part.mergedAt, part });
  }
  steps.sort((a, b) => a.at - b.at);
  for (const step of steps) {
    if ('copy' in step) {
      values = flippedComponent(step.copy, flipped);
      continue;
    }
    const added = flippedComponent(valuesOfComponent(state, obj, step.part), flipped);
    values =
      step.part.over === true
        ? { ...added, abilities: [...added.abilities, ...values.abilities] }
        : { ...values, abilities: [...values.abilities, ...added.abilities] };
  }
  return values;
}

/**
 * CR 730.2h: the values of a component of a flipped merged permanent, with its alternative characteristics when it is a flip card. The alternative half is left out of what it gives: the
 * components are joined (CR 702.140e) and the half is applied already, so `copiableValues` must not apply it again to the joined abilities.
 */
function flippedComponent(values: CopiableValues, flipped: boolean): CopiableValues {
  if (!flipped || values.flip === undefined) return values;
  const { flip: _alternative, ...shown } = applyFlip(values);
  return shown;
}

/** The values a component of a merged permanent prints: its token's definition, or its card's face. */
function valuesOfComponent(
  state: GameState,
  obj: GameObject,
  part: MergedComponent,
): CopiableValues {
  if (part.token !== null) return valuesOfToken(part.token, part.face === 1);
  return printedCardValues(state, { ...obj, card: part.card, token: null, face: part.face });
}

/** The values a permanent has in play: a face-down one has none of its own (null), a Room's locked half is blanked. */
function inPlayValues(obj: GameObject, values: CopiableValues): CopiableValues | null {
  // Layer 1b (CR 613.2b, 708.2, 708.10): a face-down permanent has the characteristics of the rules for face-down permanents, applied after the copy effects, so one
  // that became a copy keeps them and one that is copied is copied as it is (CR 707.2).
  if (isFaceDown(obj)) return null;
  // CR 709.5 (Room): on the battlefield a locked half gives the permanent no name, mana cost or rules text; the designations are the permanent's own, so a copy is locked or
  // unlocked by its own (they are not copiable values, CR 709.5c).
  const inPlay = obj.zone === 'battlefield' || obj.zone === 'phased';
  return inPlay ? applyDoors(values, obj.unlockedDoors ?? []) : values;
}

const solvedLists = new WeakMap<readonly Ability[], readonly Ability[]>();

/**
 * CR 702.169, 719.3b, 719.3c (Case): the "Solved" abilities of a Case are there as long as the permanent has the solved designation, and not before; the abilities that no
 * "Solved" label gates (the "To solve" trigger included) are there always. The designation is the permanent's own (it is not a copiable value, CR 719.3b), so a copy has the
 * abilities its own designation gives it. The list is made once for each list of abilities and designation, and only for a card that has such an ability.
 */
function atSolved(values: CopiableValues, solved: boolean): CopiableValues {
  const { abilities } = values;
  if (!abilities.some((a) => a.kind === 'solved')) return values;
  if (!solved) {
    const unsolved = abilities.filter((a) => a.kind !== 'solved');
    return { ...values, abilities: unsolved };
  }
  let list = solvedLists.get(abilities);
  if (list === undefined) {
    list = abilities.flatMap((a) => (a.kind === 'solved' ? a.abilities : [a]));
    solvedLists.set(abilities, list);
  }
  return { ...values, abilities: list };
}

const levelled = new WeakMap<readonly Ability[], Map<number, readonly Ability[]>>();

/**
 * CR 716.2a, 716.2b (D-235): the abilities of a Class that its level gives it. The abilities of a class level bar are there from its level on; the level is the permanent's own
 * (not a copiable value), so a copy of a Class has the abilities of its own level. The list is made once for each list of abilities and level.
 */
function atLevel(values: CopiableValues, level: number): CopiableValues {
  const { abilities } = values;
  if (!abilities.some((a) => a.kind === 'level')) return values;
  let byLevel = levelled.get(abilities);
  if (byLevel === undefined) {
    byLevel = new Map();
    levelled.set(abilities, byLevel);
  }
  let list = byLevel.get(level);
  if (list === undefined) {
    list = abilities.flatMap((a) =>
      a.kind === 'level' ? (level >= a.level ? a.abilities : []) : [a],
    );
    byLevel.set(level, list);
  }
  return { ...values, abilities: list };
}

const stationed = new WeakMap<readonly Ability[], Map<number, readonly Ability[]>>();

/**
 * CR 721.2a, 721.4 (Station): the abilities of a station symbol are there as long as the permanent has `threshold` or more charge counters on it; the others (the station
 * ability, the abilities printed before the first symbol) are there at every count. The charge counters are the permanent's own (counters are not copiable, CR 707.2), so a copy
 * has the abilities its own counters give it. The list is made once for each list of abilities and number of counters, and only for a card that has such an ability.
 */
function atStation(values: CopiableValues, charge: number): CopiableValues {
  const { abilities } = values;
  if (!abilities.some((a) => a.kind === 'stationLevel')) return values;
  let byCount = stationed.get(abilities);
  if (byCount === undefined) {
    byCount = new Map();
    stationed.set(abilities, byCount);
  }
  let list = byCount.get(charge);
  if (list === undefined) {
    list = abilities.flatMap((a) =>
      a.kind === 'stationLevel' ? (charge >= a.threshold ? a.abilities : []) : [a],
    );
    byCount.set(charge, list);
  }
  return { ...values, abilities: list };
}

const banded = new WeakMap<readonly Ability[], Map<number, readonly Ability[]>>();

/**
 * CR 711.2, 711.2a, 711.2b, 711.4 (Leveler): the abilities of a level symbol are there as long as the permanent has at least `min` level counters on it and, with a `max`, no more than
 * `max`; the others (the level up ability, the abilities printed before the first symbol) are there at every count. The level counters are the permanent's own (counters are not
 * copiable, CR 707.2), so a copy has the abilities its own counters give it. The list is made once for each list of abilities and number of counters, and only for a card that has such an ability.
 */
function atLevelBand(values: CopiableValues, counters: number): CopiableValues {
  const { abilities } = values;
  if (!abilities.some((a) => a.kind === 'levelBand')) return values;
  let byCount = banded.get(abilities);
  if (byCount === undefined) {
    byCount = new Map();
    banded.set(abilities, byCount);
  }
  let list = byCount.get(counters);
  if (list === undefined) {
    list = abilities.flatMap((a) =>
      a.kind === 'levelBand'
        ? counters >= a.min && (a.max === undefined || counters <= a.max)
          ? a.abilities
          : []
        : [a],
    );
    byCount.set(counters, list);
  }
  return { ...values, abilities: list };
}

/** Whether a copy effect currently gives `obj` the values of another object (layer 1). */
export function isCopying(state: GameState, obj: GameObject): boolean {
  return effectsOn(state, obj.id).some(
    (effect) => effect.change.kind === 'copy' && effect.change.asEntersBecomes !== true,
  );
}

/**
 * What a player is told of the latest copy effect on `obj` (CR 613.7): the object it copied, that object's name when `obj` kept its
 * own (CR 707.9b), whether it was a token, and what the exception left or gave `obj` (`CopyKept`). Null without a copy effect.
 */
export function copyOriginOf(
  state: GameState,
  obj: GameObject,
): {
  readonly from?: ObjectId;
  readonly name?: string;
  readonly token?: true;
  readonly kept?: CopyKept;
} | null {
  let origin: { from?: ObjectId; name?: string; token?: true; kept?: CopyKept } | null = null;
  for (const effect of effectsOn(state, obj.id)) {
    if (effect.change.kind !== 'copy') continue;
    const { copiedFrom, copiedName, copiedToken, kept } = effect.change;
    origin = {
      ...(copiedFrom === undefined ? {} : { from: copiedFrom }),
      ...(copiedName === undefined ? {} : { name: copiedName }),
      ...(copiedToken === undefined ? {} : { token: copiedToken }),
      ...(kept === undefined ? {} : { kept }),
    };
  }
  return origin;
}
