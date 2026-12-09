/**
 * Fuse (CR 702.102; the rules text was not available in this repository to check the subrules): a split card with Fuse may be cast from its owner's hand as both halves at once. It is
 * one spell (the `castSpell` `face` one past the last half, `fusedFaceIndex`) whose face is derived here: the combined characteristics of the card (CR 709.4b, 709.4c: both names, the
 * combined mana cost, so the mana value is the sum, every type, color and ability), the target slots of the left half then those of the right half, and the left half's instructions
 * followed by the right half's. Each half's slots are its own: a target illegal as the spell resolves makes only the instructions that name it do nothing (CR 608.2b), and the spell is
 * removed only when every target is illegal.
 *
 * The two halves were written separately, so they use the same target ids (`t1`) and the same ids for what a resolution chooses; the right half's ids are renamed here, a pure rewrite
 * that keeps its meaning (every reference is renamed with the name it refers to).
 */
import type { SpellText, TargetSpec } from '../ast/types';
import type { CardDefinition, CardFace } from '../cards/definition';
import { combinedValues, fusedFaceIndex } from './layouts';

/** The suffix of a renamed id of the right half: no card text writes one. */
const RIGHT = '~fused2';

/** The keys of a `TargetSpec` that name another slot of the same text (an earlier slot's id). */
const SLOT_KEYS = new Set([
  'differentFrom',
  'sameControllerAs',
  'chosenByControllerOf',
  'ownedByTarget',
]);

/** The keys that name what an earlier `chooseObjects` of the resolution remembered. */
const CHOSEN_KEYS = new Set(['chosen', 'fromChosen']);

const renamed = (id: string): string => `${id}${RIGHT}`;

/**
 * The value with every target id and every chosen id renamed: `{ kind: 'target', id }`, `{ kind: 'chosen', id }`, a `chooseObjects`'s `id`, a slot's own `id` and the keys that name
 * another slot or a chosen set. Everything else is kept as it is.
 */
function renameIds(value: unknown, isSpec = false): unknown {
  if (Array.isArray(value)) return value.map((item) => renameIds(item));
  if (value === null || typeof value !== 'object') return value;
  const record = value as Record<string, unknown>;
  const spec = isSpec || ('id' in record && 'what' in record);
  const refers =
    record.kind === 'target' || record.kind === 'chosen' || record.kind === 'chooseObjects';
  const out: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(record)) {
    if (key === 'id' && typeof field === 'string' && (spec || refers)) {
      out[key] = renamed(field);
    } else if (spec && SLOT_KEYS.has(key) && typeof field === 'string') {
      out[key] = renamed(field);
    } else if (spec && key === 'alsoDifferentFrom' && Array.isArray(field)) {
      out[key] = field.map((id) => (typeof id === 'string' ? renamed(id) : id));
    } else if (CHOSEN_KEYS.has(key) && typeof field === 'string') {
      out[key] = renamed(field);
    } else {
      out[key] = renameIds(field);
    }
  }
  return out;
}

/** The spell text of the right half, with its ids renamed so that none is one of the left half's. */
function rightText(text: SpellText): SpellText {
  return renameIds(text) as SpellText;
}

/** The text of the fused spell: the slots of both halves, the left half's instructions and then the right half's (CR 702.102). */
function fusedText(left: SpellText | null, right: SpellText | null): SpellText | null {
  if (left === null && right === null) return null;
  const second = right === null ? null : rightText(right);
  const targets: TargetSpec[] = [...(left?.targets ?? []), ...(second?.targets ?? [])];
  const effects = [left?.effect, second?.effect].filter((e) => e !== undefined);
  return {
    ...(targets.length > 0 ? { targets } : {}),
    effect: { kind: 'sequence', effects },
    ...(left?.x === true || second?.x === true ? { x: true } : {}),
  };
}

const fusedFaces = new WeakMap<CardDefinition, CardFace>();

/** The face of the card cast as both halves (CR 702.102, 709.4b, 709.4c), made once per definition (definitions never change). */
export function fusedFace(def: CardDefinition): CardFace {
  const known = fusedFaces.get(def);
  if (known !== undefined) return known;
  const [left, right] = def.faces;
  if (left === undefined || right === undefined) throw new Error(`${def.name} has no two halves`);
  const combined = combinedValues(def);
  const face: CardFace = {
    ...combined.characteristics,
    abilities: combined.abilities,
    spell: fusedText(left.spell, right.spell),
  };
  fusedFaces.set(def, face);
  return face;
}

/** The face `index` of the card: a printed face, or the fused face of a split card with Fuse (`fusedFaceIndex`). */
export function faceAt(def: CardDefinition, index: number): CardFace | undefined {
  const printed = def.faces[index];
  if (printed !== undefined) return printed;
  return index === fusedFaceIndex(def) ? fusedFace(def) : undefined;
}

/** Whether `face` is the fused face of the card (both halves cast as one spell). */
export function isFusedFace(def: CardDefinition, face: number): boolean {
  return face === fusedFaceIndex(def);
}
