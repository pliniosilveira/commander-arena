/**
 * Face-down permanents (CR 708, 701.40, D-308): what a face-down permanent is, and the one place that reads `GameObject.faceDown`.
 *
 * A face-down permanent is the same object as the card it represents, with different characteristics (CR 708.2, 400.7): a 2/2 creature with no name, no subtypes, no mana
 * cost, no text (CR 701.40a, 708.2a). They are its copiable values, applied as layer 1b, after the copy effects and before every later layer (CR 613.2b, 708.10), so
 * `copiableValues` (rules/copiable.ts) applies `FACE_DOWN_VALUES` and everything that reads characteristics (`derive`, `typeViewOf`, last-known information, the text of a
 * source) sees a nameless 2/2 and cannot name the card. The code that can name it is the code that reads the card behind the object (`state.cards`, `definitionOf`): the
 * view (`view.ts`), the log of the web, `determinize`. They ask `isFaceDown` and `faceDownLabel` here.
 *
 * The field is read nowhere else (`test/face-down-reads.test.ts` fails when another file reads or writes it): every reader asks a function below, as for pairing
 * (`rules/pairing.ts`). This module imports nothing that reads `derive`, so `rules/copiable.ts` can import it.
 */
import type { CardFace } from '../cards/definition';
import type { ObjectId } from '../ids';
import type { CopiableValues, FaceDownBy, GameObject, GameState } from '../state/types';
import { intrinsicManaAbilities } from './land-types';

/** CR 708.2a, 701.40a: a 2/2 creature with no name, no subtypes, no mana cost and no text; it has no supertype, no color and no ability either (CR 708.2). */
export const FACE_DOWN_VALUES: CopiableValues = {
  characteristics: {
    name: '',
    manaCost: null,
    supertypes: [],
    types: ['creature'],
    subtypes: [],
    colors: [],
    power: 2,
    toughness: 2,
    loyalty: null,
    defense: null,
    oracleText: '',
  },
  abilities: [],
};

/**
 * CR 701.58a (Cloak): a cloaked permanent is a face-down 2/2 creature like a manifested one, and it has ward {2} (CR 702.21). The ward is part of its face-down values, so it is
 * a copiable value of layer 1b and goes with the permanent until it is turned face up (CR 708.8).
 */
export const FACE_DOWN_CLOAK_VALUES: CopiableValues = {
  characteristics: FACE_DOWN_VALUES.characteristics,
  abilities: [
    { kind: 'keyword', keyword: { kind: 'ward', cost: [{ kind: 'mana', symbols: ['2'] }] } },
  ],
};

/**
 * "Return it to the battlefield face down ... It's a Forest land" (CR 708.2, 613.2b): the characteristics the effect gives the face-down permanent are those of a land with the
 * Forest subtype and nothing else: no name, mana cost, color, power, toughness or text. Its mana ability is the one of its basic land type (CR 305.6, `rules/land-types.ts`).
 */
export const FACE_DOWN_FOREST_LAND_VALUES: CopiableValues = {
  characteristics: {
    name: '',
    manaCost: null,
    supertypes: [],
    types: ['land'],
    subtypes: ['Forest'],
    colors: [],
    power: null,
    toughness: null,
    loyalty: null,
    defense: null,
    oracleText: '',
  },
  // CR 305.6: a land with a basic land type has the intrinsic ability "{T}: Add {G}", which the printed values of a face-down permanent have to carry (derive adds it only to a land that gains the type).
  abilities: intrinsicManaAbilities(['land'], ['Forest']),
};

/**
 * "They're 2/2 Cyberman artifact creatures" (CR 708.2, 708.2a, 613.2b): a face-down permanent the effect makes a 2/2 Cyberman artifact creature, with no name, mana cost, color or
 * text of its own.
 */
export const FACE_DOWN_CYBERMAN_VALUES: CopiableValues = {
  characteristics: {
    ...FACE_DOWN_VALUES.characteristics,
    types: ['artifact', 'creature'],
    subtypes: ['Cyberman'],
  },
  abilities: [],
};

/** The characteristics a face-down permanent has, by what made it face down (CR 708.2, 613.2b). */
export function faceDownValuesOf(obj: GameObject): CopiableValues {
  switch (obj.faceDown?.by) {
    case 'forestLand':
      return FACE_DOWN_FOREST_LAND_VALUES;
    case 'cyberman':
      return FACE_DOWN_CYBERMAN_VALUES;
    // CR 702.168a (Disguise): a face-down 2/2 with ward {2}, as a cloaked permanent is.
    case 'disguise':
    case 'cloak':
      return FACE_DOWN_CLOAK_VALUES;
    default:
      return FACE_DOWN_VALUES;
  }
}

/** The face of a card cast face down by Illusionary Mask as the spell it is (CR 708.4): the face-down characteristics, with no cost, text or choice of its own. */
export const MASKED_SPELL_FACE: CardFace = {
  ...FACE_DOWN_VALUES.characteristics,
  abilities: [],
  spell: null,
};

/** True for a face-down permanent (on the battlefield or phased out). */
export function isFaceDown(obj: GameObject): boolean {
  return obj.faceDown !== undefined;
}

/** What made the permanent face down, or null for a face-up one. */
export function faceDownBy(obj: GameObject): FaceDownBy | null {
  return obj.faceDown?.by ?? null;
}

/** CR 702.37c, 702.168a: what a card cast with this alternative cost is face down by (`morph` or `disguise`), or null when the alternative does not cast a card face down. */
export function faceDownByAlternative(alternative: string | undefined): FaceDownBy | null {
  return alternative === 'morph' || alternative === 'disguise' ? alternative : null;
}

/** The label of a face-down permanent, "Face-down creature 2" (CR 708.6): the one thing every player may call it. Null for a face-up object. */
export function faceDownLabel(obj: GameObject): string | null {
  if (obj.faceDown === undefined) return null;
  return obj.faceDown.by === 'forestLand'
    ? `Face-down land ${obj.faceDown.n}`
    : `Face-down creature ${obj.faceDown.n}`;
}

/**
 * The label number a permanent that becomes face down now gets (CR 708.6): the smallest positive integer that no other face-down permanent, on the battlefield or
 * phased out, has. The labels in play are unique, and a permanent keeps its own for as long as it is face down.
 */
export function nextFaceDownNumber(state: GameState): number {
  const used = new Set<number>();
  for (const id of [...state.battlefield, ...(state.phased ?? [])]) {
    const n = state.objects[id]?.faceDown?.n;
    if (n !== undefined) used.add(n);
  }
  let n = 1;
  while (used.has(n)) n += 1;
  return n;
}

/** The fields a permanent that enters face down by `by` has (`{}` for a face-up entry), for the object `moveObject` creates. */
export function faceDownEntry(
  state: GameState,
  by: FaceDownBy | undefined,
): { readonly faceDown?: { readonly by: FaceDownBy; readonly n: number } } {
  return by === undefined ? {} : { faceDown: { by, n: nextFaceDownNumber(state) } };
}

/** The fields of a card cast face down (CR 702.37c, 708.4): a spell on the stack that is face down by `by`, labelled `n` (the label a spell has is provisional: the permanent it becomes is labelled as it enters). */
export function faceDownSpellFields(
  by: FaceDownBy,
  n: number,
): { readonly faceDown: { readonly by: FaceDownBy; readonly n: number } } {
  return { faceDown: { by, n } };
}

/** The object as it is when turned face up (CR 708.8): the same object, with the face-down status gone. Everything else about it is unchanged. */
export function withoutFaceDown(obj: GameObject): GameObject {
  const { faceDown: _gone, ...rest } = obj;
  return rest;
}

/** The object as it is when an effect turns it face down by `by` (CR 708.2a): the same object, labelled with the smallest free face-down number (CR 708.6). */
export function withFaceDown(state: GameState, obj: GameObject, by: FaceDownBy): GameObject {
  return { ...obj, faceDown: { by, n: nextFaceDownNumber(state) } };
}

/** The face-down permanents on the battlefield or phased out, in battlefield order. */
export function faceDownPermanents(state: GameState): readonly ObjectId[] {
  return [...state.battlefield, ...(state.phased ?? [])].filter(
    (id) => state.objects[id]?.faceDown !== undefined,
  );
}
