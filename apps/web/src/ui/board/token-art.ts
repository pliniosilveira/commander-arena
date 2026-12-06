import {
  createRequestQueue,
  type RequestQueue,
  roleHalfName,
  tokenKeywordWords,
  tokenSearchQuery,
} from '@commander-arena/cards';
import type { TokenDefinition } from '@commander-arena/engine';
import { useEffect, useState } from 'react';
import { type ArtVersion, type CardArt, parseCardArt } from './image-uris';
import { createLookupCache, outcomeOf } from './lookup-cache';
import { chosenTokenArt, tokenChoiceKey } from './token-choices';

/** What makes two token cards the same token, whatever their art: Scryfall keeps one card per printing family. */
function sameToken(a: unknown, b: unknown): boolean {
  if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) return false;
  const [x, y] = [a as Record<string, unknown>, b as Record<string, unknown>];
  return (
    ['name', 'type_line', 'oracle_text', 'power', 'toughness'].every(
      (field) => typeof x[field] === typeof y[field] && x[field] === y[field],
    ) && JSON.stringify(x.colors) === JSON.stringify(y.colors)
  );
}

/**
 * Rules text as two wordings of one ability compare equal: Scryfall writes "this creature" where a
 * card that makes the token says "this token", and the two differ in case and punctuation.
 */
export function plainText(text: unknown): string {
  return typeof text !== 'string'
    ? ''
    : text
        .toLowerCase()
        .replace(/\([^)]*\)/g, '')
        .replace(/\bthis (token|creature|artifact|permanent)\b/g, 'this')
        .replace(/[^a-z0-9+/{}]+/g, ' ')
        .trim();
}

/** The comma-separated parts of a rules text, in any order: "Flying, vigilance" and "Vigilance, flying" say the same. */
function partsOf(text: unknown): string {
  return typeof text !== 'string'
    ? ''
    : text
        .toLowerCase()
        .replace(/\([^)]*\)/g, '')
        .split(/[,\n]/)
        .map((part) => part.trim())
        .filter((part) => part !== '')
        .sort()
        .join('|');
}

/**
 * What to compare a Scryfall token card's rules text with: the token's own text, or, for a token whose text is only its keywords (the
 * Angel with flying: the definition keeps them as abilities and no text), those keywords as Scryfall prints them. Undefined for a
 * token with neither, which the search already narrowed to the textless cards.
 */
export function tokenWantedText(token: TokenDefinition): string | undefined {
  if (token.oracleText.trim() !== '') return token.oracleText;
  const words = tokenKeywordWords(token);
  const text = words.join(', ');
  return text === '' ? undefined : `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
}

/**
 * The image of the token an answer names. An ambiguous or malformed answer is not an image match:
 * the whole answer must be there (`has_more` false) and name one token. Several cards name one
 * token when they agree on name, type line, rules text, power, toughness and colors (the Pest of
 * two printings Scryfall keeps apart); the first, which the query asked to be the best printing,
 * gives the image. When the cards are different tokens (the two Pests of Strixhaven: one gains life
 * when it attacks, the other when it dies), `oracleText`, the rules text of the token asked for,
 * picks the ones that say the same; with none or without it the answer stays ambiguous.
 */
export function parseTokenSearch(answer: unknown, oracleText?: string): CardArt | null {
  if (typeof answer !== 'object' || answer === null) return null;
  const list = answer as { total_cards?: unknown; has_more?: unknown; data?: unknown };
  if (
    list.has_more !== false ||
    !Array.isArray(list.data) ||
    list.data.length === 0 ||
    list.total_cards !== list.data.length
  ) {
    return null;
  }
  const all: readonly unknown[] = list.data;
  const wanted = oracleText === undefined ? null : plainText(oracleText);
  const named =
    all.length === 1 || wanted === null
      ? all
      : all.filter(
          (card) =>
            typeof card === 'object' &&
            card !== null &&
            (plainText((card as { oracle_text?: unknown }).oracle_text) === wanted ||
              partsOf((card as { oracle_text?: unknown }).oracle_text) === partsOf(oracleText)),
        );
  const [first, ...rest] = named;
  if (first === undefined || !rest.every((card) => sameToken(first, card))) return null;
  return parseCardArt(first);
}

/**
 * The printing the owner chose for a Role found only as a lower half (issue 783): the Virtuous Role is drawn from Royal // Virtuous
 * (Wilds of Eldraine Commander tokens, number 2), not from Monster // Virtuous. By set code and collector number.
 */
const CHOSEN_HALF_PRINTING: Readonly<Record<string, string>> = { Virtuous: 'twoc/2' };

/**
 * The picture of a Role among flip cards (`roleHalfName`): the cards with a half of exactly that name whose rules text is the token's.
 * A card where the Role is the upper half is drawn as it is; one where it is the lower half is drawn turned (`turned`), so the Role
 * reads upright. Upper halves come first, then the owner's choice, then Scryfall's order. Null when no card has the half, or the
 * answer is incomplete.
 */
export function parseRoleSearch(
  answer: unknown,
  half: string,
  oracleText?: string,
): CardArt | null {
  if (typeof answer !== 'object' || answer === null) return null;
  const list = answer as { has_more?: unknown; data?: unknown };
  if (list.has_more !== false || !Array.isArray(list.data)) return null;
  const wanted = oracleText === undefined ? null : plainText(oracleText);
  const found: { card: Record<string, unknown>; index: number; key: string }[] = [];
  for (const raw of list.data as readonly unknown[]) {
    if (typeof raw !== 'object' || raw === null) continue;
    const card = raw as Record<string, unknown>;
    if (card.layout !== 'flip' || !Array.isArray(card.card_faces)) continue;
    const index = (card.card_faces as readonly unknown[]).findIndex((face) => {
      const f = face as { name?: unknown; oracle_text?: unknown } | null;
      return f?.name === half && (wanted === null || plainText(f.oracle_text) === wanted);
    });
    if (index !== 0 && index !== 1) continue;
    found.push({ card, index, key: `${String(card.set)}/${String(card.collector_number)}` });
  }
  const chosen = CHOSEN_HALF_PRINTING[half];
  const rank = (f: (typeof found)[number]) => (f.index === 0 ? 0 : f.key === chosen ? 1 : 2);
  const best = [...found].sort((a, b) => rank(a) - rank(b))[0];
  if (best === undefined) return null;
  const art = parseCardArt(best.card);
  return art === null ? null : best.index === 1 ? { ...art, turned: true } : art;
}

/** Caches successes, definitive misses and in-flight requests across instances and image versions; a failed request is asked again later. */
export function createTokenArtLookup(queue: RequestQueue, now?: () => number) {
  const cache = createLookupCache<CardArt>(now);
  return (query: string, oracleText?: string, half?: string): Promise<CardArt | null> =>
    cache(`${query}\n${oracleText ?? ''}`, async () =>
      outcomeOf(
        await queue.request({
          url: `https://api.scryfall.com/cards/search?q=${encodeURIComponent(query)}`,
        }),
        (json) =>
          half === undefined
            ? parseTokenSearch(json, oracleText)
            : parseRoleSearch(json, half, oracleText),
      ),
    );
}

/**
 * The search for an emblem card. A named emblem (the Ring) by its name; the generic "Emblem" an effect makes by the name of
 * what made it (`source`), as Scryfall names emblem cards "<card name> Emblem" (issue 783). Null when there is neither.
 */
export function emblemSearchQuery(name: string, source?: string): string | null {
  if (name !== '' && name !== 'Emblem') return `!${JSON.stringify(name)} t:emblem game:paper`;
  return source === undefined || source === ''
    ? null
    : `!${JSON.stringify(`${source} Emblem`)} t:emblem game:paper`;
}

const queue = createRequestQueue({
  fetch: (url, init) => fetch(url, init),
  now: () => performance.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  maxErrorRetries: 0,
});
const lookup = createTokenArtLookup(queue);
const helperLookup = createHelperArtLookup(queue);

/** A token's picture: its address, and whether it is drawn upside down (the lower half of a flip card, `CardArt.turned`). */
export interface TokenPicture {
  readonly url: string;
  readonly turned: boolean;
}

function pictureOf(art: CardArt | null | undefined, version: ArtVersion): TokenPicture | null {
  const url = art?.[version] ?? null;
  return url === null ? null : { url, turned: art?.turned === true };
}

export function useTokenArt(
  definition: TokenDefinition | undefined,
  version: ArtVersion,
): TokenPicture | null {
  const query = definition === undefined ? null : tokenSearchQuery(definition);
  const text = definition === undefined ? undefined : tokenWantedText(definition);
  const half = definition === undefined ? null : roleHalfName(definition);
  const [found, setFound] = useState<{ query: string; art: CardArt | null } | null>(null);
  // The art the player chose for this token on the deck screen wins over the best printing.
  const chosen = definition === undefined ? null : chosenTokenArt(tokenChoiceKey(definition));
  useEffect(() => {
    if (query === null || chosen !== null) return;
    let alive = true;
    void lookup(query, text, half ?? undefined).then((art) => {
      if (alive) setFound({ query, art });
    });
    return () => {
      alive = false;
    };
  }, [query, text, half, chosen]);
  if (chosen !== null) return pictureOf(chosen, version) ?? pictureOf(chosen, 'normal');
  return found?.query === query ? pictureOf(found?.art, version) : null;
}

/**
 * The search for one of Scryfall's helper cards by the exact name of the card or of one of its faces: "Poison Counter", "Energy
 * Reserve", "Experience", "The Initiative", "Day", a dungeon card (issue 783). The printed extras that keep a player's counters,
 * designations and dungeon; art-series cards are left out.
 */
export function helperCardQuery(name: string): string {
  return `!${JSON.stringify(name)} game:paper include:extras (t:card or t:dungeon) -layout:art_series`;
}

/**
 * The picture of the helper card or face named `face` in a search answer: a card of exactly that name first (the City's Blessing
 * token over City's Blessing // Elemental), else the face of that name of a two-faced card (The Initiative of Undercity // The
 * Initiative). Null when none has a picture, or the answer is incomplete.
 */
export function parseHelperSearch(answer: unknown, face: string): CardArt | null {
  if (typeof answer !== 'object' || answer === null) return null;
  const list = answer as { has_more?: unknown; data?: unknown };
  if (list.has_more !== false || !Array.isArray(list.data)) return null;
  const cards = (list.data as readonly unknown[]).filter(
    (c): c is Record<string, unknown> => typeof c === 'object' && c !== null,
  );
  for (const card of cards) {
    if (card.name !== face || card.image_uris === undefined) continue;
    const art = parseCardArt(card);
    if (art !== null) return art;
  }
  for (const card of cards) {
    if (!Array.isArray(card.card_faces)) continue;
    const named = (card.card_faces as readonly unknown[]).find(
      (f) => typeof f === 'object' && f !== null && (f as { name?: unknown }).name === face,
    );
    const art = named === undefined ? null : parseCardArt(named);
    if (art !== null) return art;
  }
  return null;
}

/** Caches the helper cards' pictures by face name, as `createTokenArtLookup` does for tokens. */
export function createHelperArtLookup(queue: RequestQueue, now?: () => number) {
  const cache = createLookupCache<CardArt>(now);
  return (face: string): Promise<CardArt | null> =>
    cache(face, async () =>
      outcomeOf(
        await queue.request({
          url: `https://api.scryfall.com/cards/search?q=${encodeURIComponent(helperCardQuery(face))}`,
        }),
        (json) => parseHelperSearch(json, face),
      ),
    );
}

/** The picture of the one card a search finds (with `text`, the one whose text it is): null while it is asked for or when there is none. */
function useSearchedArt(query: string | null, version: ArtVersion, text?: string): string | null {
  const [found, setFound] = useState<{ query: string; art: CardArt | null } | null>(null);
  useEffect(() => {
    if (query === null) return;
    let alive = true;
    void lookup(query, text).then((art) => {
      if (alive) setFound({ query, art });
    });
    return () => {
      alive = false;
    };
  }, [query, text]);
  return found?.query === query ? (found?.art?.[version] ?? null) : null;
}

/**
 * The picture of the emblem card named `name` (the Ring), or of the emblem card of `source` with the emblem's `text`: null
 * while it is asked for, when Scryfall has no such card (or none with that text), or for `name` null.
 */
export function useEmblemArt(
  name: string | null,
  version: ArtVersion,
  source?: string,
  text?: string,
): string | null {
  return useSearchedArt(
    name === null ? null : emblemSearchQuery(name, source),
    version,
    source === undefined ? undefined : text,
  );
}

/**
 * The picture of the helper card or face named `name` ("Poison Counter", "Max Speed", "Tomb of Annihilation"); null for `name`
 * null, while it is asked for, or when Scryfall has none.
 */
export function useHelperCardArt(name: string | null, version: ArtVersion): string | null {
  const [found, setFound] = useState<{ name: string; art: CardArt | null } | null>(null);
  useEffect(() => {
    if (name === null) return;
    let alive = true;
    void helperLookup(name).then((art) => {
      if (alive) setFound({ name, art });
    });
    return () => {
      alive = false;
    };
  }, [name]);
  return found?.name === name ? (found?.art?.[version] ?? null) : null;
}
