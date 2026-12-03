/**
 * The picture links of the printings an imported deck's list names, stored with the saved deck (`SavedDeck.printingArt`) so the board
 * draws the listed printing at once in a game instead of asking Scryfall for it at every page load. Asked once per printing the deck
 * does not have yet; a failure only leaves them out (the board then asks for each one as before) and never fails the import.
 */
import {
  type ListedPrinting,
  listedPrintings,
  type PrintingArtFetch,
  type PrintingArtMap,
  printingKey,
} from '@commander-arena/cards';
import type { DeckStoreApi, SavedDeck } from './types';

/** Asks Scryfall for the pictures of printings by set and number (`fetchPrintingArt` over the page's request queue). */
export type FetchPrintingArt = (wanted: readonly ListedPrinting[]) => Promise<PrintingArtFetch>;

/**
 * Stores with the deck just saved the pictures of the printings its text names: `known` are links already in hand (a printing chosen
 * by the special-frame option), the others are fetched. Never throws.
 */
export async function storeListedArt(
  decks: Pick<DeckStoreApi, 'addPrintingArt'>,
  saved: SavedDeck,
  fetchArt: FetchPrintingArt,
  known: PrintingArtMap = {},
): Promise<void> {
  try {
    const have = { ...saved.printingArt, ...known };
    const wanted = listedPrintings(saved.text).filter(
      (p) => have[printingKey(p.set, p.collector)] === undefined,
    );
    const fetched = wanted.length === 0 ? {} : (await fetchArt(wanted)).art;
    const added = { ...known, ...fetched };
    if (Object.keys(added).length > 0) await decks.addPrintingArt(saved.id, added);
  } catch {
    // The deck stays saved; its pictures are asked for in the game, as before.
  }
}

/**
 * Saves the deck `name` with the new text of a printing picked on the deck screen, and that printing's links (`art`, from the search the
 * picker made): they replace the entry of the printing the line named before, which is dropped once no line names it.
 */
export async function savePickedPrinting(
  decks: Pick<DeckStoreApi, 'save' | 'addPrintingArt'>,
  name: string,
  text: string,
  art: PrintingArtMap,
): Promise<SavedDeck> {
  const saved = await decks.save({ name, text });
  await decks.addPrintingArt(saved.id, art);
  return saved;
}
