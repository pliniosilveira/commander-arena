/**
 * The permanents whose type line is not the one their card prints (issue 838): "It's an Angel in addition to its other types"
 * (CR 205.1b, 613.1d, layer 4), "becomes an artifact creature", "loses all creature types". The engine's view carries only the
 * types an object has now, and the board draws the printed card, so nothing showed the change. The host holds the state, so it
 * reads each visible card's printed face and sends the page the printed type line of the ones that differ. Pure.
 *
 * Left out: tokens (their frame already reads the types they have now), copies (the card they copy prints other types, which is
 * not an effect on this one), melded and face-down permanents (no single printed face to compare with). A changeling (CR
 * 702.73a) has every creature type by a characteristic-defining ability of its card: that is what the card says, not a change.
 */
import {
  type Ability,
  CREATURE_TYPES,
  type GameState,
  type GameView,
  type ObjectView,
  printedFaceOf,
} from '@commander-arena/engine';
import { hasEveryCreatureType } from '../ui/format';

/** A printed type line: what the card says, to set against the one the permanent has now. */
export interface PrintedTypes {
  readonly supertypes: ObjectView['supertypes'];
  readonly types: ObjectView['types'];
  readonly subtypes: ObjectView['subtypes'];
}

/** What a permanent gained and lost against its card, in the words of a type line ("Angel", "Artifact"). */
export interface TypeChange {
  readonly added: readonly string[];
  readonly lost: readonly string[];
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function hasChangeling(abilities: readonly Ability[]): boolean {
  return abilities.some((a) => a.kind === 'keyword' && a.keyword.kind === 'changeling');
}

/**
 * The difference between the type line a permanent has now and its printed one, or null when they hold the same words. A
 * changeling's every creature type counts as one word on both sides, so it is never listed type by type.
 */
export function typeChangeOf(now: PrintedTypes, printed: PrintedTypes): TypeChange | null {
  const words = (t: PrintedTypes): string[] => [
    ...t.supertypes.map(cap),
    ...t.types.map(cap),
    ...(hasEveryCreatureType(t) ? ['every creature type'] : t.subtypes),
  ];
  const before = words(printed);
  const after = words(now);
  const added = after.filter((w) => !before.includes(w));
  const lost = before.filter((w) => !after.includes(w));
  return added.length === 0 && lost.length === 0 ? null : { added, lost };
}

/**
 * A crewed Vehicle (CR 702.122, 301.7) is an artifact creature until end of turn: its tile and preview already say "crewed", so that alone
 * is not marked again.
 */
function crewedOnly(change: TypeChange, printed: PrintedTypes): boolean {
  return (
    printed.subtypes.includes('Vehicle') &&
    change.lost.length === 0 &&
    change.added.length === 1 &&
    change.added[0] === 'Creature'
  );
}

/** "Gained Angel; lost Human." — what an effect changed, as the preview writes it. */
export function typeChangeWords(change: TypeChange): string {
  const parts = [
    ...(change.added.length === 0 ? [] : [`Gained ${change.added.join(', ')}`]),
    ...(change.lost.length === 0 ? [] : [`lost ${change.lost.join(', ')}`]),
  ];
  const text = parts.join('; ');
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
}

/** The short mark of a tile: "+Angel", "−Creature", the added words first. */
export function typeChangeMark(change: TypeChange): string {
  return [...change.added.map((w) => `+${w}`), ...change.lost.map((w) => `\u2212${w}`)].join(' ');
}

/** The printed type line of every visible card permanent whose types are not the printed ones, by object id. Empty for most boards. */
export function typeChangeNotes(
  state: GameState,
  view: GameView,
): Readonly<Record<string, PrintedTypes>> {
  const notes: Record<string, PrintedTypes> = {};
  for (const o of view.battlefield) {
    if (o.isToken || o.permanentCopy === true || o.meld !== undefined) continue;
    const obj = state.objects[o.id];
    // CR 708.2 (D-312): a face-down permanent's card is nobody's to read here.
    if (obj === undefined || obj.faceDown !== undefined || obj.card === null) continue;
    const card = state.cards[obj.card];
    // CR 710.1b: the half of a flipped permanent that is up, not the top half.
    const def = card === undefined ? undefined : state.definitions[card.definition];
    const face = def === undefined ? undefined : printedFaceOf(def, obj);
    if (face === undefined || face === null) continue;
    // CR 702.73a: the changeling's card defines every creature type, so that is what it prints.
    const printed: PrintedTypes = {
      supertypes: face.supertypes,
      types: face.types,
      subtypes: hasChangeling(face.abilities)
        ? [...new Set([...face.subtypes, ...CREATURE_TYPES])]
        : face.subtypes,
    };
    const change = typeChangeOf(o, printed);
    if (change === null || crewedOnly(change, printed)) continue;
    notes[o.id] = printed;
  }
  return notes;
}
