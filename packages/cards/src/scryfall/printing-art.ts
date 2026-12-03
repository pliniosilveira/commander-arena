/**
 * The pictures of the printings a decklist names (`1x Name (set) 12`), so the board draws the listed printing at once instead of
 * asking Scryfall for it at every page load. A precon's snapshot and an imported deck keep them as a map by `printingKey`; they are
 * fetched by set and collector number through `POST /cards/collection`, at most 75 identifiers per request, through the one shared
 * request queue (its spacing and 429 back-off apply).
 *
 * The same check as the board's own lookup of one printing: a printing whose card has another name than the list's line is not used
 * (a list that names the printing of another card must not draw that card). Scryfall's `name` is the oracle name, so a Universes
 * Beyond printing under another printed name passes. Only https links on Scryfall's image host are kept.
 */
import { z } from 'zod';
import { parseDecklist } from '../decklist/index';
import { frontFaceName } from './names';
import type { RequestQueue } from './queue';
import { COLLECTION_BATCH_SIZE } from './resolve';

/** The pictures of one printing, and the front face name of the card it answers, as Scryfall writes it. */
export interface PrintingArt {
  readonly name: string;
  readonly normal: string | null;
  readonly artCrop: string | null;
}

/** By `printingKey`: `<set in lower case>/<collector number>`. */
export type PrintingArtMap = Readonly<Record<string, PrintingArt>>;

/** A printing a decklist names, with the name of the card on its line. */
export interface ListedPrinting {
  readonly name: string;
  readonly set: string;
  readonly collector: string;
}

export const printingKey = (set: string, collector: string): string =>
  `${set.toLowerCase()}/${collector}`;

const IMAGE_HOST = /^https:\/\/cards\.scryfall\.io\//u;
const link = z.string().regex(IMAGE_HOST).nullable();

/** The map as a snapshot or a saved deck stores it: only Scryfall-hosted links pass. */
export const printingArtMapSchema = z.record(
  z.string().regex(/^[a-z0-9]+\/\S+$/u),
  z.strictObject({ name: z.string().min(1), normal: link, artCrop: link }),
);

/** The printings of the commander and main sections of a list, one per set and number. */
export function listedPrintings(text: string): ListedPrinting[] {
  const { sections } = parseDecklist(text);
  const found = new Map<string, ListedPrinting>();
  for (const entry of [...sections.commander, ...sections.main]) {
    if (entry.set === null || entry.collector === null) continue;
    const key = printingKey(entry.set, entry.collector);
    if (!found.has(key)) {
      found.set(key, {
        name: entry.name,
        set: entry.set.toLowerCase(),
        collector: entry.collector,
      });
    }
  }
  return [...found.values()];
}

const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const safe = (value: unknown): string | null => {
  const url = text(value);
  return IMAGE_HOST.test(url) ? url : null;
};
const sameCard = (a: string, b: string): boolean =>
  frontFaceName(a).toLowerCase() === frontFaceName(b).toLowerCase();

/** The pictures of one card object of Scryfall when it is the card named `name`; a double-faced card's are its front face's. */
export function printingArtOf(card: unknown, name: string): PrintingArt | null {
  if (typeof card !== 'object' || card === null) return null;
  const raw = card as { name?: unknown; image_uris?: unknown; card_faces?: unknown };
  const answered = text(raw.name);
  if (answered === '' || !sameCard(answered, name)) return null;
  const front = Array.isArray(raw.card_faces)
    ? (raw.card_faces[0] as { image_uris?: unknown } | undefined)?.image_uris
    : undefined;
  const uris = (raw.image_uris ?? front) as Record<string, unknown> | null | undefined;
  if (typeof uris !== 'object' || uris === null) return null;
  const normal = safe(uris.normal);
  const artCrop = safe(uris.art_crop);
  if (normal === null && artCrop === null) return null;
  return { name: frontFaceName(answered), normal, artCrop };
}

/** The pictures a `/cards/collection` answer gives for the printings asked for, matched by set and number, never by position. */
export function printingArtFromCollection(
  answer: unknown,
  wanted: readonly ListedPrinting[],
): Record<string, PrintingArt> {
  const byKey = new Map(wanted.map((p) => [printingKey(p.set, p.collector), p]));
  const data = (answer as { data?: unknown } | null)?.data;
  const found: Record<string, PrintingArt> = {};
  if (!Array.isArray(data)) return found;
  for (const card of data) {
    const raw = (card ?? {}) as { set?: unknown; collector_number?: unknown };
    const key = printingKey(text(raw.set), text(raw.collector_number));
    const asked = byKey.get(key);
    const art = asked === undefined ? null : printingArtOf(card, asked.name);
    if (art !== null) found[key] = art;
  }
  return found;
}

export interface PrintingArtFetch {
  /** The pictures found, by `printingKey`. A printing Scryfall does not have, or that answers another card, is absent. */
  readonly art: PrintingArtMap;
  /** How many requests failed (network, server, rate limit, a refusal): their printings are absent too. */
  readonly failedRequests: number;
}

/** The pictures of `wanted`, by set and collector number, in batches of 75. Never throws. */
export async function fetchPrintingArt(
  queue: Pick<RequestQueue, 'request'>,
  wanted: readonly ListedPrinting[],
): Promise<PrintingArtFetch> {
  const art: Record<string, PrintingArt> = {};
  let failedRequests = 0;
  for (let i = 0; i < wanted.length; i += COLLECTION_BATCH_SIZE) {
    const batch = wanted.slice(i, i + COLLECTION_BATCH_SIZE);
    try {
      const outcome = await queue.request({
        url: 'https://api.scryfall.com/cards/collection',
        method: 'POST',
        json: {
          identifiers: batch.map((p) => ({
            set: p.set.toLowerCase(),
            collector_number: p.collector,
          })),
        },
      });
      if (outcome.kind !== 'response' || !outcome.ok) {
        failedRequests += 1;
        continue;
      }
      Object.assign(art, printingArtFromCollection(outcome.json, batch));
    } catch {
      failedRequests += 1;
    }
  }
  return { art, failedRequests };
}

/** The map with its keys sorted, so a file that holds it does not change when nothing else did. */
export function sortedPrintingArt(art: PrintingArtMap): PrintingArtMap {
  const sorted: Record<string, PrintingArt> = {};
  for (const key of Object.keys(art).sort()) {
    const entry = art[key];
    if (entry !== undefined) {
      sorted[key] = { name: entry.name, normal: entry.normal, artCrop: entry.artCrop };
    }
  }
  return sorted;
}
