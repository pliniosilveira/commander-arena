/**
 * The picture links of the printings the decks on the table list, stored with the decks (a precon snapshot's `printingArt`, a saved
 * deck's), so the board draws the listed printing at once instead of asking Scryfall and drawing nothing until it answers
 * (`useListedArt`, `commander-art.ts`). Kept by seat for the one game on the table and replaced when the next game starts, as the
 * printings of `deck-printings.ts` are.
 *
 * A printing the board had to look up is also remembered in this browser (localStorage, at most `REMEMBERED` printings), so a deck
 * saved before its pictures were stored is drawn at once on the next visit. A browser that refuses storage just asks again.
 */
import type { PrintingArt, PrintingArtMap } from '@commander-arena/cards';
import { frontFaceName, printingKey } from '@commander-arena/cards';
import type { CardPrinting } from './deck-printings';
import type { ArtVersion, CardArt } from './image-uris';

const known = new Map<number, PrintingArtMap>();

/** The maps of the game that starts now: `maps[seat]` is the one of the deck that seat plays (the human is seat 0). */
export function setGamePrintingArt(maps: readonly PrintingArtMap[]): void {
  known.clear();
  maps.forEach((map, seat) => {
    known.set(seat, map);
  });
}

const STORAGE_KEY = 'commander-arena.printing-art';
/** The printings this browser remembers; the oldest is forgotten first. */
export const REMEMBERED = 400;
const IMAGE_HOST = /^https:\/\/cards\.scryfall\.io\//u;
const link = (value: unknown): string | null =>
  typeof value === 'string' && IMAGE_HOST.test(value) ? value : null;

let remembered: Map<string, PrintingArt> | null = null;

function memory(): Map<string, PrintingArt> {
  if (remembered !== null) return remembered;
  remembered = new Map();
  try {
    const raw: unknown = JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) ?? '{}');
    if (typeof raw === 'object' && raw !== null) {
      for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
        const entry = value as { name?: unknown; normal?: unknown; artCrop?: unknown } | null;
        if (typeof entry?.name !== 'string') continue;
        const art = { name: entry.name, normal: link(entry.normal), artCrop: link(entry.artCrop) };
        if (art.normal !== null || art.artCrop !== null) remembered.set(key, art);
      }
    }
  } catch {
    // Storage unavailable or damaged: nothing is remembered.
  }
  return remembered;
}

/** Remembers in this browser the pictures the board looked up for a printing of the card `name`. */
export function rememberPrintingArt(printing: CardPrinting, name: string, art: CardArt): void {
  const entry = {
    name: frontFaceName(name),
    normal: link(art.normal),
    artCrop: link(art.art_crop),
  };
  if (entry.normal === null && entry.artCrop === null) return;
  const map = memory();
  const key = printingKey(printing.set, printing.collector);
  map.delete(key);
  map.set(key, entry);
  for (const oldest of map.keys()) {
    if (map.size <= REMEMBERED) break;
    map.delete(oldest);
  }
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(map)));
  } catch {
    // Kept for this visit only.
  }
}

/** Forgets what this module read from storage (tests). */
export function resetRememberedPrintingArt(): void {
  remembered = null;
}

/**
 * The stored picture of the printing `printing` of the card `name` in the deck of seat `owner`, or one this browser remembers:
 * `undefined` when neither has it (the board then looks it up). A printing stored for another card gives `null`, as the lookup
 * does: the card is drawn by name. A small picture is the normal one.
 */
export function storedPrintingArt(
  owner: number,
  printing: CardPrinting,
  name: string,
  version: ArtVersion,
): string | null | undefined {
  const key = printingKey(printing.set, printing.collector);
  const entry = known.get(owner)?.[key] ?? memory().get(key);
  if (entry === undefined) return undefined;
  if (frontFaceName(entry.name).toLowerCase() !== frontFaceName(name).toLowerCase()) return null;
  return version === 'art_crop' ? entry.artCrop : entry.normal;
}
