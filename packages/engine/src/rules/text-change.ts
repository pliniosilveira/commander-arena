/**
 * Layer 3 (CR 613.1c): text-changing effects (CR 612). "Change the text of that creature by replacing all instances of one creature type with Vampire" (`changeText`) replaces each instance
 * of a creature type in the text printed on the object. Layer 3 comes after layer 1 (copy effects) and before layer 4: the copiable values (`copiable.ts`) are the base, the text changes are applied
 * to them in timestamp order (CR 613.7), and everything after them (`derive`, the static abilities of permanents) reads the result.
 *
 * What it changes (CR 612.2: only words used in the correct way, here as a creature type):
 * - the creature types of the type line (a Rat card becomes a Vampire);
 * - the creature type words of the abilities printed on the object, wherever the AST names one: a group a static or triggered ability names ("other Rat creatures you control"), the types of a
 *   token an ability creates, the filter of a typecycling ability.
 * It never changes the name (CR 612.2: a word used as part of a name is not used as a creature type), the rules text shown for the card, nor an ability another effect granted: the layer
 * works on the printed abilities, and grants are applied in layer 6 afterwards (CR 612.3).
 *
 * Copiable values leave text-changing effects out (CR 707.2): a copy of the creature has the original words, so `copiableValues` stays as it is and this is the one function that adds layer 3.
 */
import type { Ability } from '../ast/types';
import type { Subtype } from '../characteristics';
import type { ObjectId } from '../ids';
import type { ContinuousEffect, CopiableValues, GameObject, GameState } from '../state/types';
import { copiableValues } from './copiable';
import { effectsOn } from './effects-on';

type TextChange = { readonly from: Subtype; readonly to: Subtype };

/** The keys of the AST that hold creature type words: a filter's `subtypes` and `notSubtypes`, a token's `subtypes`, `addSubtypes`, `setCreatureTypes` and the like. */
const TYPE_KEY = /subtype|creaturetype/i;

/** The `changeText` effects among `effects`, in the order they are given (timestamp order, CR 613.7). */
export function textChangesOf(effects: readonly ContinuousEffect[]): readonly TextChange[] {
  const out: TextChange[] = [];
  for (const e of effects) {
    if (e.change.kind === 'changeText') out.push({ from: e.change.from, to: e.change.to });
  }
  return out;
}

function replaceWord(word: string, changes: readonly TextChange[]): string {
  let now = word;
  for (const c of changes) if (now === c.from) now = c.to;
  return now;
}

/** A list of type words with each changed word replaced, a word that is already there not repeated. */
function replaceList(list: readonly Subtype[], changes: readonly TextChange[]): readonly Subtype[] {
  let changed = false;
  const next: Subtype[] = [];
  for (const word of list) {
    const now = replaceWord(word, changes);
    if (now !== word) changed = true;
    if (!next.includes(now)) next.push(now);
    else changed = true;
  }
  return changed ? next : list;
}

/** `value` with every creature type word in a type-named key replaced; objects and arrays that hold none are returned as they were. */
function replaceIn(value: unknown, changes: readonly TextChange[]): unknown {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    let changed = false;
    const next = value.map((item) => {
      const now = replaceIn(item, changes);
      if (now !== item) changed = true;
      return now;
    });
    return changed ? next : value;
  }
  let changed = false;
  const next: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    let now: unknown;
    if (TYPE_KEY.test(key) && typeof child === 'string') now = replaceWord(child, changes);
    else if (
      TYPE_KEY.test(key) &&
      Array.isArray(child) &&
      child.every((c) => typeof c === 'string')
    ) {
      now = replaceList(child as readonly string[], changes);
    } else now = replaceIn(child, changes);
    if (now !== child) changed = true;
    next[key] = now;
  }
  return changed ? next : value;
}

const changedAbilities = new WeakMap<readonly Ability[], Map<string, readonly Ability[]>>();

/** The abilities with the creature type words changed (CR 612.2), kept for the list of abilities and the changes, so the answer is the same objects every time. */
export function changeAbilityText(
  abilities: readonly Ability[],
  changes: readonly TextChange[],
): readonly Ability[] {
  if (changes.length === 0 || abilities.length === 0) return abilities;
  const key = JSON.stringify(changes);
  let byChange = changedAbilities.get(abilities);
  if (byChange === undefined) {
    byChange = new Map();
    changedAbilities.set(abilities, byChange);
  }
  let hit = byChange.get(key);
  if (hit === undefined) {
    hit = replaceIn(abilities, changes) as readonly Ability[];
    byChange.set(key, hit);
  }
  return hit;
}

const changedValues = new WeakMap<CopiableValues, Map<string, CopiableValues>>();

/** CR 613.1c: the copiable values with the text changes applied; the values themselves when there are none. */
export function applyTextLayer(
  values: CopiableValues,
  effects: readonly ContinuousEffect[],
): CopiableValues {
  const changes = textChangesOf(effects);
  if (changes.length === 0) return values;
  const key = JSON.stringify(changes);
  let byChange = changedValues.get(values);
  if (byChange === undefined) {
    byChange = new Map();
    changedValues.set(values, byChange);
  }
  let hit = byChange.get(key);
  if (hit === undefined) {
    const subtypes = replaceList(values.characteristics.subtypes, changes);
    hit = {
      ...values,
      characteristics:
        subtypes === values.characteristics.subtypes
          ? values.characteristics
          : { ...values.characteristics, subtypes },
      abilities: changeAbilityText(values.abilities, changes),
    };
    byChange.set(key, hit);
  }
  return hit;
}

/**
 * The values `derive` starts from: the copiable values of the object (layer 1) with the text-changing effects on it applied (layer 3, CR 613.1c). Without a `changeText` effect on the
 * object they are `copiableValues` itself. The values another copy effect would copy are `copiableValues` and not these (CR 707.2).
 */
export function textValuesOf(state: GameState, obj: GameObject): CopiableValues {
  const effects = effectsOn(state, obj.id);
  const changed = applyTextLayer(copiableValues(state, obj), effects);
  // CR 612.5, 613.1c (Exchange of Words): the rules text is the other object's, as the text layer leaves it; the last exchange in timestamp order decides.
  let partner: ObjectId | undefined;
  // Deadpool, Trading Card: a text box exchanged for good is the other's text as it was then; whichever exchange has the later timestamp decides (CR 613.7).
  let fixed: readonly Ability[] | undefined;
  for (const e of effects) {
    if (e.change.kind === 'exchangeText') {
      partner = e.change.with;
      fixed = undefined;
    } else if (e.change.kind === 'exchangedText') {
      fixed = e.change.abilities;
      partner = undefined;
    }
  }
  if (fixed !== undefined) return withText(changed, fixed);
  const other = partner === undefined ? undefined : state.objects[partner];
  if (other === undefined) return changed;
  const theirs = applyTextLayer(copiableValues(state, other), effectsOn(state, other.id));
  return exchanged(changed, theirs);
}

const fixedValues = new WeakMap<CopiableValues, WeakMap<readonly Ability[], CopiableValues>>();

/** `mine` with the rules text `abilities`, kept by the pair so the answer is the same object every time. */
function withText(mine: CopiableValues, abilities: readonly Ability[]): CopiableValues {
  let byText = fixedValues.get(mine);
  if (byText === undefined) {
    byText = new WeakMap();
    fixedValues.set(mine, byText);
  }
  let hit = byText.get(abilities);
  if (hit === undefined) {
    hit = { ...mine, abilities };
    byText.set(abilities, hit);
  }
  return hit;
}

const exchangedValues = new WeakMap<CopiableValues, WeakMap<CopiableValues, CopiableValues>>();

/** `mine` with the abilities of `theirs`, kept by the pair so the answer is the same object every time. */
function exchanged(mine: CopiableValues, theirs: CopiableValues): CopiableValues {
  let byOther = exchangedValues.get(mine);
  if (byOther === undefined) {
    byOther = new WeakMap();
    exchangedValues.set(mine, byOther);
  }
  let hit = byOther.get(theirs);
  if (hit === undefined) {
    hit = { ...mine, abilities: theirs.abilities };
    byOther.set(theirs, hit);
  }
  return hit;
}
