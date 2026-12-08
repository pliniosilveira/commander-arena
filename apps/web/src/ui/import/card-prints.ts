/**
 * The printings of one card, for the picker of the deck screen's card dialog: one Scryfall search for every paper printing of the
 * card by exact name, newest first. Nothing here is stored: when Scryfall cannot be reached the dialog keeps the printing the deck
 * already carries.
 */
import {
  createRequestQueue,
  fetchPrintingArt,
  frontFaceName,
  type ListedPrinting,
  type PrintingArtFetch,
  type PrintingArtMap,
  printingKey,
} from '@commander-arena/cards';
import { useEffect, useState } from 'react';

export interface CardPrint {
  readonly id: string;
  readonly setCode: string;
  readonly setName: string;
  readonly collector: string;
  readonly released: string;
  readonly rarity: string;
  /** Extra frames that make a printing look different: "Borderless", "Showcase", "Extended art", "Full art". */
  readonly frames: readonly string[];
  readonly foilOnly: boolean;
  /** The printing shows another name than the card's own (a Universes Beyond reprint): drawn on the table it would look like another card. */
  readonly renamed: boolean;
  readonly small: string | null;
  readonly normal: string;
  readonly large: string;
  /** The cropped art, which the board draws on a small tile; null when Scryfall gives none. */
  readonly artCrop: string | null;
  /** The card is drawn upside down: the token asked for is the lower half of a flip card (a Role, issue 783). */
  readonly turned?: true;
}

export function cardPrintsUrl(name: string): string {
  const front = (name.split(' // ')[0] ?? name).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const query = `!"${front}" game:paper`;
  return `https://api.scryfall.com/cards/search?q=${encodeURIComponent(query)}&unique=prints&order=released&dir=desc`;
}

const HOST = /^https:\/\/cards\.scryfall\.io\//;
const str = (value: unknown): string => (typeof value === 'string' ? value : '');

function imagesOf(card: Record<string, unknown>): Record<string, unknown> | null {
  const direct = card.image_uris;
  if (typeof direct === 'object' && direct !== null) return direct as Record<string, unknown>;
  const front = Array.isArray(card.card_faces) ? card.card_faces[0] : null;
  const uris = (front as { image_uris?: unknown } | null)?.image_uris;
  return typeof uris === 'object' && uris !== null ? (uris as Record<string, unknown>) : null;
}

/** The printings of a search answer that have a Scryfall-hosted picture; anything else is skipped. */
export function parseCardPrints(answer: unknown): readonly CardPrint[] {
  const data = (answer as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return [];
  const prints: CardPrint[] = [];
  for (const raw of data) {
    if (typeof raw !== 'object' || raw === null) continue;
    const card = raw as Record<string, unknown>;
    const uris = imagesOf(card);
    const normal = str(uris?.normal);
    const large = str(uris?.large) || normal;
    if (!HOST.test(normal) || !HOST.test(large)) continue;
    const small = str(uris?.small);
    const artCrop = str(uris?.art_crop);
    const frameEffects = Array.isArray(card.frame_effects) ? card.frame_effects : [];
    const frames = [
      card.border_color === 'borderless' && 'Borderless',
      frameEffects.includes('showcase') && 'Showcase',
      frameEffects.includes('extendedart') && 'Extended art',
      card.full_art === true && 'Full art',
    ].filter((f): f is string => typeof f === 'string');
    prints.push({
      id: str(card.id),
      setCode: str(card.set).toUpperCase(),
      setName: str(card.set_name),
      collector: str(card.collector_number),
      released: str(card.released_at),
      rarity: str(card.rarity),
      frames,
      foilOnly: card.nonfoil === false,
      renamed: str(card.printed_name) !== '' && str(card.printed_name) !== str(card.name),
      small: HOST.test(small) ? small : null,
      normal,
      large,
      artCrop: HOST.test(artCrop) ? artCrop : null,
    });
  }
  return prints;
}

export function printLabel(print: CardPrint): string {
  const extra = print.frames.length > 0 ? ` · ${print.frames.join(', ')}` : '';
  return `${print.setName} #${print.collector}${extra}`;
}

const queue = createRequestQueue({
  fetch: (url, init) => fetch(url, init),
  now: () => performance.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  maxErrorRetries: 0,
});
const cache = new Map<string, Promise<readonly CardPrint[]>>();

/** The pictures of printings by set and number, for a deck to keep (`storeListedArt`), through this page's one request queue. */
export const fetchListedArt = (wanted: readonly ListedPrinting[]): Promise<PrintingArtFetch> =>
  fetchPrintingArt(queue, wanted);

/** The entry a deck keeps for a printing picked from a search answer: its links are already in hand, nothing is asked again. */
export function printArtOf(name: string, print: CardPrint): PrintingArtMap {
  return {
    [printingKey(print.setCode, print.collector)]: {
      name: frontFaceName(name),
      normal: print.normal,
      artCrop: print.artCrop,
    },
  };
}

/** The printings of the card `name`, one search per card. A failure that says nothing about the card (offline, rate limited) is not remembered. */
export function findPrints(name: string): Promise<readonly CardPrint[]> {
  const url = cardPrintsUrl(name);
  let result = cache.get(url);
  if (result === undefined) {
    const fresh: Promise<readonly CardPrint[]> = queue
      .request({ url })
      .then((r) => {
        if (r.kind === 'failure') cache.delete(url);
        return r.kind === 'response' && r.ok ? parseCardPrints(r.json) : [];
      })
      .catch(() => {
        cache.delete(url);
        return [];
      });
    cache.set(url, fresh);
    result = fresh;
  }
  return result;
}

export type PrintsState =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly prints: readonly CardPrint[] };

/** The printings of the card `name`, `loading` while asked for; an unreachable Scryfall is `ready` with none. */
export function useCardPrints(name: string): PrintsState {
  const [found, setFound] = useState<{ name: string; prints: readonly CardPrint[] } | null>(null);
  useEffect(() => {
    let alive = true;
    void findPrints(name).then((prints) => {
      if (alive) setFound({ name, prints });
    });
    return () => {
      alive = false;
    };
  }, [name]);
  return found?.name === name ? { status: 'ready', prints: found.prints } : { status: 'loading' };
}

/** A printing a deck's text lists: set code (any case) and collector number. */
export interface ListedKey {
  readonly set: string;
  readonly collector: string;
}

export const listedKey = (key: ListedKey): string => `${key.set.toLowerCase()}/${key.collector}`;

/** The picture a listed printing is drawn with, and the name of the card it belongs to. */
export interface ListedImage {
  readonly name: string;
  readonly normal: string;
  /** The cropped art of the printing, for the cells of the deck lists; null when Scryfall gives none. */
  readonly artCrop: string | null;
}

/** The printings of a `/cards/collection` answer by `listedKey`; those without a Scryfall-hosted picture are left out. */
export function parseListedImages(answer: unknown): ReadonlyMap<string, ListedImage> {
  const data = (answer as { data?: unknown } | null)?.data;
  const found = new Map<string, ListedImage>();
  if (!Array.isArray(data)) return found;
  for (const raw of data) {
    if (typeof raw !== 'object' || raw === null) continue;
    const card = raw as Record<string, unknown>;
    const uris = imagesOf(card);
    const normal = str(uris?.normal);
    const artCrop = str(uris?.art_crop);
    if (!HOST.test(normal)) continue;
    found.set(listedKey({ set: str(card.set), collector: str(card.collector_number) }), {
      name: str(card.name),
      normal,
      artCrop: HOST.test(artCrop) ? artCrop : null,
    });
  }
  return found;
}

/** Scryfall takes at most 75 identifiers per `/cards/collection` request. */
const BATCH = 75;
const listed = new Map<string, Promise<ListedImage | null>>();

/** The pictures of printings by set and number, in as few requests as possible; a printing Scryfall cannot give is absent. */
export async function loadListedImages(
  keys: readonly ListedKey[],
): Promise<ReadonlyMap<string, ListedImage>> {
  const wanted = [...new Map(keys.map((k) => [listedKey(k), k])).entries()];
  const missing = wanted.filter(([id]) => !listed.has(id));
  for (let i = 0; i < missing.length; i += BATCH) {
    const batch = missing.slice(i, i + BATCH);
    const answer = queue
      .request({
        url: 'https://api.scryfall.com/cards/collection',
        method: 'POST',
        json: {
          identifiers: batch.map(([, k]) => ({
            set: k.set.toLowerCase(),
            collector_number: k.collector,
          })),
        },
      })
      .then((r) => (r.kind === 'response' && r.ok ? parseListedImages(r.json) : new Map()))
      .catch(() => new Map<string, ListedImage>());
    for (const [id] of batch)
      listed.set(
        id,
        answer.then((found) => found.get(id) ?? null),
      );
  }
  const out = new Map<string, ListedImage>();
  await Promise.all(
    wanted.map(async ([id]) => {
      const image = await listed.get(id);
      if (image !== null && image !== undefined) out.set(id, image);
    }),
  );
  return out;
}

/** What the deck lists know of the pictures of listed printings: those found so far, and whether a request is still out. */
export interface ListedImages {
  readonly images: ReadonlyMap<string, ListedImage>;
  /** A printing asked for has no answer yet: draw nothing for it rather than another picture that the answer would replace. */
  readonly pending: boolean;
}

/**
 * The pictures of the listed printings of a deck, by `listedKey`. The pictures found stay while more are asked for (a printing
 * picked on the deck screen changes the list), so a card already drawn is never drawn again in another picture; `pending` while
 * a printing has no answer yet. A printing Scryfall cannot give is absent once it answered.
 */
export function useListedImages(keys: readonly ListedKey[]): ListedImages {
  const id = JSON.stringify([...new Set(keys.map(listedKey))].sort());
  const [found, setFound] = useState<{ id: string; images: ReadonlyMap<string, ListedImage> }>({
    id: '[]',
    images: new Map(),
  });
  useEffect(() => {
    const wanted = (JSON.parse(id) as string[]).map((entry): ListedKey => {
      const cut = entry.indexOf('/');
      return { set: entry.slice(0, cut), collector: entry.slice(cut + 1) };
    });
    if (wanted.length === 0) return;
    let alive = true;
    void loadListedImages(wanted).then((images) => {
      if (alive) setFound((now) => ({ id, images: new Map([...now.images, ...images]) }));
    });
    return () => {
      alive = false;
    };
  }, [id]);
  return { images: found.images, pending: id !== '[]' && found.id !== id };
}
