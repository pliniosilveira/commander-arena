/**
 * The campaign's copy of the player's deck as a list (issue 1175): which cards are the commanders, which are the other 99, and a
 * swap of one card for another that keeps the rest of the list as written (printings included, so the board shows the same art).
 * The list is read by the import pipeline's own parser (`parseDecklist`), so the sections mean what they mean when the deck is
 * played. During a campaign the deck only changes by swaps with the inventory, so it stays 100 cards.
 */
import { normalizeNameKey, parseDecklist } from '@commander-arena/cards';

export interface DeckCard {
  readonly name: string;
  readonly count: number;
}

/** Does `written` name `name` (either face of a two-faced card)? */
export function sameCard(written: string, name: string): boolean {
  const key = normalizeNameKey(written);
  return [name, ...name.split(' // ')].some((n) => normalizeNameKey(n) === key);
}

/** The commanders, by name: one, or two partners. */
export function commanderNamesOf(text: string): string[] {
  return parseDecklist(text).sections.commander.map((entry) => entry.name);
}

/** The other 99, one entry per line, in list order. */
export function mainCardsOf(text: string): DeckCard[] {
  return parseDecklist(text).sections.main.map((entry) => ({
    name: entry.name,
    count: entry.count,
  }));
}

/** Is `name` in the deck, commanders included? */
export function deckHas(text: string, name: string): boolean {
  const { commander, main } = parseDecklist(text).sections;
  return [...commander, ...main].some((entry) => sameCard(name, entry.name));
}

/** The list with one copy of `cut` (one of the 99) replaced by one `add`; null when `cut` is not among the 99. */
export function swapCard(text: string, cut: string, add: string): string | null {
  const main = parseDecklist(text).sections.main;
  const entry = main.find((e) => sameCard(cut, e.name));
  if (entry === undefined) return null;
  const lines = text.split('\n');
  const at = entry.line - 1;
  const line = lines[at];
  if (line === undefined) return null;
  // The new card goes after the last of the 99, so the sections stay as they were.
  const last = Math.max(...main.map((e) => e.line)) - 1;
  lines.splice(last + 1, 0, `1 ${add}`);
  if (entry.count > 1) {
    lines[at] = line.replace(/^(\s*)\d+/, `$1${entry.count - 1}`);
  } else {
    lines.splice(at, 1);
  }
  return lines.join('\n');
}
