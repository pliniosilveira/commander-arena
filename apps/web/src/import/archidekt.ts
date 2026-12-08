/**
 * Import from an Archidekt link (issue 308): a deck link (`archidekt.com/decks/<id>/...`) brings that deck, a player link
 * (`archidekt.com/u/<username>`) brings every public deck of the player. Archidekt does not let a page on our address read its API, so
 * the page asks the site's own route (`worker/archidekt-proxy.ts`), which asks Archidekt. The answers become decklist text with
 * `archidektDeckFromApi` (`@commander-arena/cards`). The fetch is passed in, so the tests need no network.
 */
import {
  type ArchidektDeck,
  type ArchidektDeckSummary,
  archidektDeckFromApi,
  archidektFolderFromApi,
  archidektListingFromApi,
} from '@commander-arena/cards';
import type { ImportReport, SavedDeck } from './types';

/** What a link points at: one deck, a player whose public decks are all read, or a folder whose decks (and subfolders') are read. */
export type ArchidektLink =
  | { readonly kind: 'deck'; readonly id: number }
  | { readonly kind: 'user'; readonly username: string }
  | { readonly kind: 'folder'; readonly id: number };

/** The folders a folder import reads at most, the first one and its subfolders together. */
export const MAX_FOLDERS = 50;

/** The pages of a player's decks read at most (50 decks each), as the route allows (`MAX_PAGES`). */
const MAX_PAGES = 20;

/**
 * The Archidekt deck or player a pasted link names, or null when it is not one. Accepted: `https://archidekt.com/decks/<id>[/<slug>]`,
 * `https://archidekt.com/u/<username>`, `https://archidekt.com/folders/<id>` and the deck search of one owner (`.../search/decks?ownerUsername=<username>`), with or without
 * `https://` and `www.`.
 */
export function parseArchidektLink(text: string): ArchidektLink | null {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  let url: URL;
  try {
    url = new URL(/^[a-z]+:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }
  if (!/^(www\.)?archidekt\.com$/i.test(url.hostname)) return null;
  const deck = /^\/decks\/([1-9]\d{0,9})(?:\/[^/]*)?\/?$/.exec(url.pathname);
  if (deck?.[1] !== undefined) return { kind: 'deck', id: Number(deck[1]) };
  const folder = /^\/folders\/([1-9]\d{0,9})(?:\/[^/]*)?\/?$/.exec(url.pathname);
  if (folder?.[1] !== undefined) return { kind: 'folder', id: Number(folder[1]) };
  const user = /^\/u\/([A-Za-z0-9_.-]{1,40})\/?$/.exec(url.pathname);
  if (user?.[1] !== undefined) return { kind: 'user', username: user[1] };
  const owner = url.searchParams.get('ownerUsername');
  if (
    url.pathname.startsWith('/search/decks') &&
    owner !== null &&
    /^[A-Za-z0-9_.-]{1,40}$/.test(owner)
  )
    return { kind: 'user', username: owner };
  return null;
}

type Fetch = (url: string) => Promise<Response>;

/** The body of an answer of the route, or the words of what went wrong. */
async function readJson(answer: Response, what: string): Promise<unknown> {
  const type = answer.headers.get('content-type') ?? '';
  // Not JSON at all: the page is served without the route (a copy of the site on another host, such as GitHub Pages).
  if (!type.includes('application/json')) {
    throw new Error(
      'Import from a link needs the site’s own server, which this copy of the site does not have. Export the deck as text on Archidekt and paste it instead.',
    );
  }
  const body: unknown = await answer.json();
  if (answer.status === 404 || answer.status === 403) {
    throw new Error(`${what} is private or does not exist on Archidekt.`);
  }
  if (!answer.ok) {
    const error =
      typeof body === 'object' &&
      body !== null &&
      typeof (body as { error?: unknown }).error === 'string'
        ? (body as { error: string }).error
        : `Archidekt answered ${answer.status}`;
    throw new Error(`Could not read ${what.toLowerCase()}: ${error.replace(/\.$/, '')}.`);
  }
  return body;
}

/** One deck, read through the route. Throws with words a player can read. */
export async function fetchArchidektDeck(id: number, fetchFn: Fetch): Promise<ArchidektDeck> {
  const body = await readJson(await fetchFn(`/api/archidekt/deck/${id}`), 'This deck');
  const deck = archidektDeckFromApi(id, body, { precon: false });
  if (typeof deck === 'string') throw new Error(`Could not read the deck: ${deck}.`);
  return deck;
}

/** Every public deck of a player (ids and names), page by page. Throws with words a player can read. */
export async function fetchArchidektPlayer(
  username: string,
  fetchFn: Fetch,
): Promise<readonly ArchidektDeckSummary[]> {
  const decks: ArchidektDeckSummary[] = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const answer = await fetchFn(
      `/api/archidekt/user/${encodeURIComponent(username)}?page=${page}`,
    );
    const listing = archidektListingFromApi(await readJson(answer, 'This player'));
    if (typeof listing === 'string')
      throw new Error(`Could not read the player’s decks: ${listing}.`);
    decks.push(...listing.decks);
    if (!listing.more) break;
  }
  return decks;
}

/**
 * The public decks of a folder and of its public subfolders, each deck once, folder by folder (the folder first, then its subfolders
 * in the order they are listed). At most `MAX_FOLDERS` folders are read; `truncated` says when some were left. Throws with words a
 * player can read.
 */
export async function fetchArchidektFolder(
  id: number,
  fetchFn: Fetch,
): Promise<{
  readonly name: string;
  readonly decks: readonly ArchidektDeckSummary[];
  readonly truncated: boolean;
}> {
  const decks: ArchidektDeckSummary[] = [];
  const seenDecks = new Set<number>();
  const queue = [id];
  const seenFolders = new Set<number>([id]);
  let name = 'Folder';
  let read = 0;
  while (queue.length > 0 && read < MAX_FOLDERS) {
    const folder = queue.shift() as number;
    read += 1;
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      let result: ReturnType<typeof archidektFolderFromApi>;
      try {
        const answer = await fetchFn(`/api/archidekt/folder/${folder}?page=${page}`);
        result = archidektFolderFromApi(await readJson(answer, 'This folder'));
      } catch (e) {
        if (folder === id) throw e;
        break;
      }
      if (typeof result === 'string') {
        // The folder the link names must be readable; a subfolder that is not is skipped.
        if (folder === id) throw new Error(`Could not read the folder: ${result}.`);
        break;
      }
      if (folder === id && page === 1) name = result.name;
      for (const deck of result.decks) {
        if (seenDecks.has(deck.id)) continue;
        seenDecks.add(deck.id);
        decks.push(deck);
      }
      if (page === 1) {
        for (const sub of result.subfolders) {
          if (seenFolders.has(sub.id)) continue;
          seenFolders.add(sub.id);
          queue.push(sub.id);
        }
      }
      if (!result.more) break;
    }
  }
  return { name, decks, truncated: queue.length > 0 };
}

/** A deck about to be saved: its name, its list and whether a saved deck already has that name. */
export interface PlannedDeck {
  readonly id: number;
  readonly name: string;
  readonly text: string;
  /** A saved deck has this name: saving replaces it, so the player is asked first. */
  readonly clash: boolean;
}

/**
 * The decks to save, named as on Archidekt. Two decks of the import with one name would replace each other, so the later ones get
 * " (2)", " (3)", ... A name that a saved deck already has is marked `clash` (the deck store replaces a deck saved under the same name).
 */
export function planArchidektImport(
  found: readonly Pick<ArchidektDeck, 'id' | 'name' | 'text'>[],
  saved: readonly Pick<SavedDeck, 'name'>[],
): readonly PlannedDeck[] {
  const savedNames = new Set(saved.map((deck) => deck.name.trim()));
  const taken = new Set<string>();
  return found.map((deck) => {
    const base = deck.name.trim() || `Archidekt deck ${deck.id}`;
    let name = base;
    for (let n = 2; taken.has(name); n += 1) name = `${base} (${n})`;
    taken.add(name);
    return { id: deck.id, name, text: deck.text, clash: savedNames.has(name) };
  });
}

/** What a player reads about a deck the link import saved: ready to play, or what to look at when it is opened. */
export function savedDeckStatus(
  report: Pick<ImportReport, 'playable' | 'notFound' | 'fuzzy' | 'commanders' | 'validation'>,
): string {
  if (report.playable) return 'Saved, ready to play.';
  const problems: string[] = [];
  const unknown = report.notFound.length + report.fuzzy.length;
  if (unknown > 0)
    problems.push(`${unknown} ${unknown === 1 ? 'card name' : 'card names'} not found`);
  if (report.commanders.length === 0) problems.push('no commander marked');
  const error = report.validation?.issues.find((issue) => issue.severity === 'error');
  if (error !== undefined) problems.push(error.message.replace(/\.$/, ''));
  return problems.length === 0
    ? 'Saved; open it to see what keeps it from being played.'
    : `Saved; open it to fix: ${problems.join('; ')}.`;
}
