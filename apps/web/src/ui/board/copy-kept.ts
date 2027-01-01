/**
 * A copy that kept part of itself ("..., except its name is Kimahri, Valiant Guardian and it has vigilance and this ability", CR 707.9b): what the board draws of the part it
 * copied and of the part it kept (`ObjectView.copyKept`). Pure, so it is unit tested without a DOM.
 */
import type { ObjectView } from '@commander-arena/engine';
import { keywordName } from './keywords';

type Copy = Pick<
  ObjectView,
  'name' | 'copiedName' | 'copiedToken' | 'copyKept' | 'faceDown' | 'manaCost'
>;

export interface KeptPart {
  readonly key: string;
  /** The chip on the tile: "Vigilance", the ability word of the ability ("Ronso Rage"), or "This ability". */
  readonly short: string;
  /** The line in the preview: the keyword's name, or the ability's text as the permanent's own card prints it. */
  readonly full: string;
}

export interface CopyKeptShown {
  /** The card that draws the copied part: the front face name of what it copied. Null when no card has that name to ask for (a token, or a name the copy did not keep apart). */
  readonly copiedCard: string | null;
  /** The permanent's own card, which draws the kept part. Null for a token. */
  readonly ownCard: string | null;
  /** It kept its own name. */
  readonly name: boolean;
  /** The abilities the exception gave it, keywords first. */
  readonly parts: readonly KeptPart[];
}

const THIS_ABILITY = /\bthis ability\b/i;
/** "Ronso Rage — At the beginning of ...": the ability word before the dash (CR 207.2c). */
const ABILITY_WORD = /^([^—.]{1,40}) — /u;

/**
 * The ability "and this ability" names, as the permanent's own card prints it: the one paragraph of the card that says "this ability". Null when no paragraph or more than one
 * says it, so the board never shows the wrong ability's text.
 */
export function thisAbilityText(cardText: string): string | null {
  const saying = cardText.split('\n').filter((line) => THIS_ABILITY.test(line));
  return saying.length === 1 ? (saying[0] ?? null) : null;
}

/** What to draw for a copy that kept part of itself; null for any other object, and for a face-down one (CR 708.2). */
export function copyKeptOf(o: Copy): CopyKeptShown | null {
  const kept = o.copyKept;
  if (kept === undefined || o.faceDown === true) return null;
  const parts: KeptPart[] = (kept.keywords ?? []).map((kind) => ({
    key: `keyword:${kind}`,
    short: keywordName(kind),
    full: keywordName(kind),
  }));
  if (kept.thisAbility === true) {
    const text = thisAbilityText(kept.cardText ?? '');
    const word = text === null ? null : (ABILITY_WORD.exec(text)?.[1] ?? null);
    parts.push({
      key: 'this-ability',
      short: word ?? 'This ability',
      full: text ?? 'The ability that made it a copy',
    });
  }
  return {
    // Scryfall finds a card by its front face name (D-048).
    copiedCard:
      o.copiedName === undefined || o.copiedToken === true
        ? null
        : (o.copiedName.split(' // ')[0] ?? o.copiedName),
    ownCard: kept.card ?? null,
    name: kept.name === true,
    parts,
  };
}

/**
 * How many mana symbols the printed card of what it copied shows in its title bar, so the kept name can cover the printed name and leave the cost, which is copied (CR 707.2), in
 * sight.
 */
export function costSymbols(o: Pick<ObjectView, 'manaCost'>): number {
  return o.manaCost?.length ?? 0;
}
