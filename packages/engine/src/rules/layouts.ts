/**
 * Card layouts with more than one face (CR 709, 712, 715): which faces can be cast or played, the
 * characteristics a card has in each zone, and the face a double-faced permanent transforms to.
 *
 *   split (CR 709)          either half is cast (CR 709.3); on the stack only that half exists
 *                           (CR 709.3b); in every other zone the card has both halves combined
 *                           (CR 709.4): both names, the combined mana cost, every type and ability.
 *   adventure (CR 715)      faces[0] is the card, faces[1] its Adventure (or its Omen, `isOmenFace`: shuffled into the library as it resolves instead of exiled). The Adventure exists only
 *                           on the stack (CR 715.3b, 715.4); everywhere else, and for a card cast
 *                           normally, the card has faces[0] only.
 *   modal_dfc (CR 712.3)    either face is cast or played as a land (CR 712.11b, 712.12); only the
 *                           front face exists outside the stack and the battlefield (CR 712.8a); the
 *                           face cast stays up on the battlefield (CR 712.13).
 *   transform (CR 712.2)    only the front face is cast (CR 712.11); it enters front face up (CR
 *                           712.13, 712.14) and `transform` flips it on the battlefield (CR 701.27).
 *   flip (CR 710)          faces[0] is the card (the top half, CR 710.1a), faces[1] the alternative half that a flipped permanent has on the battlefield (CR 710.1b, 710.2); only the
 *                           top half is cast and exists anywhere else. A flip card cannot transform (`isDoubleFaced` is false), see `rules/flip.ts`.
 *   meld (CR 701.42, 712.4) only the front face exists (and is cast) outside the battlefield (CR 712.4b, 712.8a,
 *                           712.8b); faces[1] is the combined back face, which only a melded permanent has
 *                           (CR 712.8g). A meld card is not a double-faced card that can transform (CR 712.4c,
 *                           712.9: `isDoubleFaced` is false for it), see `rules/melded.ts`.
 *
 * `GameObject.face` holds which face is up for a spell on the stack and a permanent on the
 * battlefield; it is 0 everywhere else, so a card that changes zone is its front face again.
 */

import type { SpellText, TargetSpec } from '../ast/types';
import type { CardDefinition, CardFace } from '../cards/definition';
import type { CardType } from '../characteristics';
import {
  COLORS,
  type Color,
  isPermanentType,
  type Subtype,
  type Supertype,
} from '../characteristics';
import { definitionOf } from '../state/ops';
import type { CopiableValues, GameObject, GameState } from '../state/types';
import { faceDownBy, MASKED_SPELL_FACE } from './face-down';
import { isFlipped } from './flip';
import { meldedManaCost } from './melded';

/** The faces a player may choose to cast (or play as a land), as indexes into `def.faces`. */
export function castableFaces(def: CardDefinition): readonly number[] {
  switch (def.layout) {
    case 'split':
    case 'adventure':
    case 'modal_dfc':
      return def.faces.map((_, index) => index);
    default:
      return [0];
  }
}

/** Whether a player chooses a face when casting or playing the card (the options carry `face`). */
export function choosesFace(def: CardDefinition): boolean {
  return castableFaces(def).length > 1;
}

/** Whether `def` is a double-faced card that can transform (CR 712.9): not split, not adventure. */
export function isDoubleFaced(def: CardDefinition): boolean {
  return (def.layout === 'transform' || def.layout === 'modal_dfc') && def.faces.length === 2;
}

/** The object as if it were being cast (or played) with `face` up: the stack face, CR 712.11c. */
export function asFace(obj: GameObject, face: number, fused = false): GameObject {
  return { ...obj, zone: 'stack', face, ...(fused ? { fused: true as const } : {}) };
}

function union<T>(lists: readonly (readonly T[])[]): T[] {
  return [...new Set(lists.flat())];
}

function orderedColors(faces: readonly CardFace[]): Color[] {
  const present = new Set<Color>(faces.flatMap((f) => f.colors));
  return COLORS.filter((c) => present.has(c));
}

/**
 * The values of a split card outside the stack (CR 709.4): `Name A // Name B`, the combined mana
 * cost (CR 709.4b: the mana value is the sum, the colors are those of both halves), every card
 * type and subtype of either half (CR 709.4c) and every ability. Spell halves have no power,
 * toughness, loyalty or defense.
 */
export function combinedValues(def: CardDefinition): CopiableValues {
  const faces = def.faces;
  const costs = faces.map((f) => f.manaCost);
  const manaCost = costs.every((c) => c === null) ? null : costs.flatMap((c) => c ?? []);
  return {
    characteristics: {
      name: faces.map((f) => f.name).join(' // '),
      manaCost,
      supertypes: union<Supertype>(faces.map((f) => f.supertypes)),
      types: union<CardType>(faces.map((f) => f.types)),
      subtypes: union<Subtype>(faces.map((f) => f.subtypes)),
      colors: orderedColors(faces),
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      oracleText: faces.map((f) => f.oracleText).join('\n//\n'),
    },
    abilities: faces.flatMap((f) => f.abilities),
    // CR 709.5b: the two halves of a Room are part of its copiable values.
    ...(isRoomDefinition(def) ? { doors: doorsOfDefinition(def) } : {}),
  };
}

/**
 * Whether `def` is a split card with a shared type line, a Room (CR 709.5): both halves are permanent cards. Such a card is cast as either half (CR 709.3) and its permanent has
 * unlocked designations (CR 709.5c), see `rules/rooms.ts`.
 */
export function isRoomDefinition(def: CardDefinition): boolean {
  return (
    def.layout === 'split' &&
    def.faces.length === 2 &&
    def.faces.every((face) => face.types.some((t) => isPermanentType(t)))
  );
}

/** The values of one printed face (CR 707.2): its characteristics and abilities. */
export function valuesOfPrintedFace(face: CardFace): CopiableValues {
  const { abilities, spell: _spell, ...characteristics } = face;
  return { characteristics, abilities };
}

/** The values of the two halves of a Room (CR 709.5b): part of its copiable values, wherever it is. */
export function doorsOfDefinition(def: CardDefinition): readonly [CopiableValues, CopiableValues] {
  const [left, right] = def.faces;
  if (left === undefined || right === undefined) throw new Error(`${def.name} has no two halves`);
  return [valuesOfPrintedFace(left), valuesOfPrintedFace(right)];
}

/** Whether the object, in this zone, has the combined characteristics of a split card: outside the stack, and on it when cast fused (CR 702.102b, 709.4d). */
export function hasCombinedFaces(def: CardDefinition, obj: GameObject): boolean {
  return def.layout === 'split' && (obj.zone !== 'stack' || obj.fused === true);
}

/** Whether the split card has Fuse (CR 702.102a): a half carries the keyword. */
export function hasFuse(def: CardDefinition): boolean {
  return (
    def.layout === 'split' &&
    def.faces.length === 2 &&
    def.faces.some((f) =>
      f.abilities.some((a) => a.kind === 'keyword' && a.keyword.kind === 'fuse'),
    )
  );
}

const TARGET_REFS = ['ownedByTarget', 'differentFrom', 'sameControllerAs', 'chosenByControllerOf'];

/**
 * `node` with every target id of `ids` renamed by `rename`: a slot's own `id`, the `{ kind: 'target', id }` that reads it and the earlier-slot references of a slot
 * (`ownedByTarget`, `differentFrom`, `sameControllerAs`, `chosenByControllerOf`, `alsoDifferentFrom`). A reference this misses points at a slot that does not exist, and validation
 * refuses the fused face.
 */
function renameTargets(
  node: unknown,
  ids: ReadonlySet<string>,
  rename: (id: string) => string,
): unknown {
  if (Array.isArray(node)) return node.map((n) => renameTargets(n, ids, rename));
  if (node === null || typeof node !== 'object') return node;
  const record = node as Record<string, unknown>;
  const isRef = record.kind === 'target' || 'what' in record;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (key === 'id' && isRef && typeof value === 'string' && ids.has(value)) {
      out[key] = rename(value);
    } else if (TARGET_REFS.includes(key) && typeof value === 'string' && ids.has(value)) {
      out[key] = rename(value);
    } else if (key === 'alsoDifferentFrom' && Array.isArray(value)) {
      out[key] = value.map((v) => (typeof v === 'string' && ids.has(v) ? rename(v) : v));
    } else {
      out[key] = renameTargets(value, ids, rename);
    }
  }
  return out;
}

function renamedHalf(face: CardFace, prefix: string): SpellText {
  const spell = face.spell ?? {};
  const ids = new Set((spell.targets ?? []).map((t) => t.id));
  return renameTargets(spell, ids, (id) => `${prefix}${id}`) as SpellText;
}

const fused = new WeakMap<object, CardFace>();

/**
 * The one face of a fused split spell (CR 702.102b, 709.4d): the characteristics of both halves combined (the combined name, mana cost, colors and types, `combinedValues`), and a spell
 * text that has the target slots of both halves and follows the left half's instructions, then the right's (CR 702.102d). The target ids are renamed per half (`f0t1`, `f1t1`) so
 * that two halves that both call their target `t1` do not clash. Made once per definition.
 */
export function fusedFace(def: CardDefinition): CardFace {
  let face = fused.get(def);
  if (face === undefined) {
    const { characteristics, abilities } = combinedValues(def);
    const [left, right] = def.faces;
    if (left === undefined || right === undefined) throw new Error(`${def.name} has no two halves`);
    const l = renamedHalf(left, 'f0');
    const r = renamedHalf(right, 'f1');
    const targets: TargetSpec[] = [...(l.targets ?? []), ...(r.targets ?? [])];
    const effects = [l.effect, r.effect].filter((e) => e !== undefined);
    face = {
      ...characteristics,
      abilities,
      spell: {
        ...(targets.length > 0 ? { targets } : {}),
        ...(effects.length > 0 ? { effect: { kind: 'sequence', effects } } : {}),
      },
    };
    fused.set(def, face);
  }
  return face;
}

/**
 * The printed face of the object on the stack or in a zone: the combined face of a fused split spell (CR 702.102b), the alternative half of a flipped permanent of a flip card (CR 710.1b,
 * 710.2; its mana cost and colors stay the top half's, CR 710.1c, which this face does not say: read them from the values `copiable.ts` gives), else the face that is up.
 */
export function printedFaceOf(def: CardDefinition, obj: GameObject): CardFace | null {
  // Illusionary Mask (CR 708.4): a card cast face down by it has none of its own text as a spell, so nothing of the card asks for a cost or a choice.
  if (obj.zone !== 'battlefield' && faceDownBy(obj) === 'mask') return MASKED_SPELL_FACE;
  if (obj.fused === true) return fusedFace(def);
  if (def.layout === 'flip' && isFlipped(obj)) return def.faces[1] ?? null;
  return def.faces[obj.face] ?? null;
}

/**
 * The face of a double-faced permanent after it transforms (CR 701.27a), or null when nothing
 * happens: the card is not double-faced (CR 712.9), or the face it would turn to is an instant or
 * sorcery face (CR 712.10, 701.27d).
 */
export function transformedFace(def: CardDefinition, current: number): number | null {
  if (!isDoubleFaced(def)) return null;
  const next = current === 0 ? 1 : 0;
  const face = def.faces[next];
  if (face === undefined) return null;
  return face.types.includes('instant') || face.types.includes('sorcery') ? null : next;
}

/**
 * What changes on a double-faced permanent that turns over to `face` besides which face is up (CR 701.27a, 712.18): it is the same object, so everything stays except the loyalty
 * counters. A permanent that was not a planeswalker and is one now has loyalty counters equal to the printed loyalty of the face that is up (CR 306.5b, 712.18); one that was a
 * planeswalker and is not one now has none; a planeswalker that turns into another keeps the loyalty it has. The rules text was not available to check the numbers.
 */
export function turnedOverPatch(
  def: CardDefinition,
  obj: GameObject,
  face: number,
): { readonly counters?: Readonly<Record<string, number>> } {
  const faces = def.faces;
  const was = faces[obj.face]?.types.includes('planeswalker') === true;
  const next = faces[face];
  const now = next?.types.includes('planeswalker') === true;
  if (was === now) return {};
  if (now && next?.loyalty !== null && next?.loyalty !== undefined) {
    return { counters: { ...obj.counters, loyalty: next.loyalty } };
  }
  if (was && !now) {
    const { loyalty: _lost, ...rest } = obj.counters;
    return { counters: rest };
  }
  return {};
}

/**
 * For the back face of a nonmodal double-faced permanent: the mana cost its mana value is calculated
 * from, which is the front face's (CR 712.8e, 202.3b); and for a melded permanent the combined mana cost of the
 * front faces of the two cards that represent it (CR 712.8g, 202.3c, D-277). Null when the rule does not apply.
 */
export function backFaceManaCost(
  state: GameState,
  def: CardDefinition,
  obj: GameObject,
): { readonly manaCost: readonly string[] | null } | null {
  if (obj.face !== 1 || obj.zone === 'stack') return null;
  if (def.layout === 'meld') {
    return obj.meldedWith === undefined ? null : { manaCost: meldedManaCost(state, obj) };
  }
  if (def.layout !== 'transform') return null;
  const front = def.faces[0];
  return front === undefined ? null : { manaCost: front.manaCost };
}

/** Whether the second face of an Adventure-layout card is an Omen (a spell face that shuffles into the library as it resolves) rather than an Adventure. */
export function isOmenFace(def: CardDefinition): boolean {
  return def.layout === 'adventure' && def.faces[1]?.subtypes.includes('Omen') === true;
}

/** Whether the object is a spell on the stack that was cast as an Adventure (CR 715.3b): the second face of an Adventure-layout card that is not an Omen. */
export function isAdventureSpell(state: GameState, obj: GameObject): boolean {
  if (obj.card === null || obj.zone !== 'stack' || obj.stack?.kind !== 'spell') return false;
  const def = definitionOf(state, obj.card);
  return def.layout === 'adventure' && obj.face === 1 && !isOmenFace(def);
}

/**
 * Whether the object is a spell on the stack that was cast as an Omen (Tarkir: Dragonstorm): the Omen half of its card, on the same two-face machinery as an Adventure
 * (cast from the hand, only that half exists on the stack) but its reminder text, "Then shuffle this card into its owner's library", replaces the exile of an Adventure.
 */
export function isOmenSpell(state: GameState, obj: GameObject): boolean {
  if (obj.card === null || obj.zone !== 'stack' || obj.stack?.kind !== 'spell') return false;
  const def = definitionOf(state, obj.card);
  return obj.face === 1 && isOmenFace(def);
}

/**
 * The halves a copy of a Room or of a flip card carries (CR 709.5b, 710.1b, 707.2): `values.doors` and `values.flip`, present or absent as they are, for the places that rebuild the
 * values of a token or a copy field by field. One spot for every layout whose halves are part of the copiable values.
 */
export function layoutParts(values: CopiableValues): Pick<CopiableValues, 'doors' | 'flip'> {
  return {
    ...(values.doors === undefined ? {} : { doors: values.doors }),
    ...(values.flip === undefined ? {} : { flip: values.flip }),
  };
}
