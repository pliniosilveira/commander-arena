/**
 * A creature's current power and toughness against the ones its card prints. The battlefield tile is the top of the printed card, cut
 * above the printed numbers, so a 6/9 looks the same whether the card prints it or an effect made it so. The badge of the tile marks
 * each number that is higher or lower (`StatBadge.tsx`).
 *
 * The printed values are the ones the app holds, never a guess: a card's are stored with its owner's deck (`deck-images.ts`), a
 * token's are in its definition. Not compared: a printed `*` (the number is defined by an ability, CR 208.2a), a card no deck on the
 * table stores, a token that no longer is the token it was made as, a face-down permanent (a 2/2 whatever its card prints, CR 708.2a),
 * a melded one (it has the characteristics of the combined back face, which is not a card of the deck, CR 712.8g) and a leveler with
 * level counters (its card prints a power and toughness for each level, CR 711.2, and the stored card has the uppermost only).
 *
 * The card is found by the name the permanent has now, so a copy is compared with the card it copies when its owner's deck stores one
 * of that name. `docs/ROADMAP.md` has the one case this gets wrong: a card that is a copy made "except" with another power and
 * toughness (a token made as such a copy has them in its definition).
 */
import type { ObjectView } from '@commander-arena/engine';
import { isFaceDownPermanent } from '../../game/face-down-text';
import { artOf } from './art';
import { storedPrintedPt } from './deck-images';

/** The power and toughness as printed: a number, or a `*` and the like. */
export interface PrintedPt {
  readonly power: string;
  readonly toughness: string;
}

export type PtChange = 'up' | 'down' | 'same';

export interface PtAgainstPrinted {
  readonly printed: PrintedPt;
  readonly power: PtChange;
  readonly toughness: PtChange;
}

const PLAIN_NUMBER = /^-?\d+$/u;

/** `current` against the printed value; `same` also when the printed value is not a plain number, which is never compared. */
export function ptChange(current: number, printed: string): PtChange {
  if (!PLAIN_NUMBER.test(printed)) return 'same';
  const value = Number(printed);
  if (current > value) return 'up';
  return current < value ? 'down' : 'same';
}

/** The power and toughness the card or token of a permanent prints, or null when the app does not know them. */
export function printedPtOf(o: ObjectView): PrintedPt | null {
  if (isFaceDownPermanent(o) || o.meld !== undefined || (o.counters.level ?? 0) > 0) return null;
  if (o.isToken) {
    const token = o.tokenDefinition;
    // A token that became a copy of something else has that name: its definition no longer describes it.
    if (token === undefined || token.name !== o.name) return null;
    return typeof token.power === 'number' && typeof token.toughness === 'number'
      ? { power: String(token.power), toughness: String(token.toughness) }
      : null;
  }
  return storedPrintedPt(artOf(o).name, o.owner, o.face ?? 0);
}

/**
 * What the tile says about a creature on the battlefield whose power or toughness is not the printed one: the printed values and
 * which number is up or down. Null when both are as printed, when they are unknown, and for everything that is not such a creature.
 */
export function ptAgainstPrinted(o: ObjectView): PtAgainstPrinted | null {
  if (o.zone !== 'battlefield' || o.power === null || o.toughness === null) return null;
  const printed = printedPtOf(o);
  if (printed === null) return null;
  const power = ptChange(o.power, printed.power);
  const toughness = ptChange(o.toughness, printed.toughness);
  return power === 'same' && toughness === 'same' ? null : { printed, power, toughness };
}

/** "printed 2/2": the words of the tile's label and, capitalised, of the badge's tooltip. */
export function printedWords(printed: PrintedPt): string {
  return `printed ${printed.power}/${printed.toughness}`;
}
