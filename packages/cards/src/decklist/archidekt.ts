/**
 * Archidekt's deck API answers (`/api/decks/<id>/` and the owner listing `/api/decks/v3/?ownerUsername=<name>`) read as decklist text, for the
 * import screen's link import and the precon tools. Pure: no network. What an answer says is untrusted, so every name passes
 * `cleanExternalText` (one line, no control characters, no mention, a length limit) and a printing is kept only when it looks like one.
 */

/** A name or a line from outside: one line, no control characters, no mention, at most 100 characters. */
export function cleanExternalText(text: string): string {
  let out = '';
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    // Control characters, zero-width and bidirectional marks, and the line and paragraph separators become spaces.
    const hidden =
      code < 0x20 ||
      (code >= 0x7f && code <= 0x9f) ||
      (code >= 0x200b && code <= 0x200f) ||
      (code >= 0x2028 && code <= 0x202e) ||
      (code >= 0x2066 && code <= 0x2069);
    out += hidden ? ' ' : char === '@' ? '@ ' : char;
  }
  return out.replace(/\s+/g, ' ').trim().slice(0, 100);
}

interface ApiCard {
  readonly quantity?: unknown;
  readonly categories?: unknown;
  readonly card?: {
    readonly oracleCard?: { readonly name?: unknown };
    readonly name?: unknown;
    readonly edition?: { readonly editioncode?: unknown };
    readonly collectorNumber?: unknown;
  };
}

/** Letters, digits and dashes only: a printing's set code and collector number come from outside and go into a decklist line. */
const SET = /^[a-z0-9]{2,6}$/i;
const COLLECTOR = /^[0-9a-z]{1,6}(?:-[0-9a-z]{1,3})?$/i;

/** ` (set) number` for a card whose answer names its printing, otherwise nothing (the line then names only the card). */
function printingOf(card: ApiCard['card']): string {
  const set = card?.edition?.editioncode;
  const number = card?.collectorNumber;
  if (typeof set !== 'string' || typeof number !== 'string') return '';
  return SET.test(set) && COLLECTOR.test(number) ? ` (${set.toLowerCase()}) ${number}` : '';
}

export interface ArchidektDeck {
  readonly id: number;
  readonly name: string;
  /** The decklist as text: "Commander", then "Mainboard", with "1x Name" lines. */
  readonly text: string;
  /** The cards of the commander and main deck, counting quantities. */
  readonly cards: number;
  /** Every card of the answer by category ("Commander 1, Sideboard 10 (left out), ..."), so a count that is not 100 can be explained in the log. */
  readonly breakdown: string;
}

/**
 * Categories left out by their name, for a ready-made deck: the boards a player keeps beside it, and the extras that come in the box.
 * "Tokens" is not on the list: a precon files real cards under it too (the token makers of the Modern Horizons 3 decks), so a category
 * of that name is left out only when Archidekt's own flag (`includedInDeck`) says it is not in the deck. A player's own deck names its
 * categories freely, so its import reads that flag and leaves out by name only the boards beside the deck (`{ precon: false }`).
 */
const OUTSIDE = /^(sideboard|maybeboard|considering|extras?|attractions?|stickers?)$/i;
const BOARDS = /^(sideboard|maybeboard|considering)$/i;

/**
 * The deck of an API answer (`/api/decks/<id>/`), its name as the owner wrote it, or a message that says what is wrong with it. `precon`
 * (default true) also leaves out the extra categories a ready-made deck comes with.
 */
export function archidektDeckFromApi(
  id: number,
  answer: unknown,
  options: { readonly precon?: boolean } = {},
): ArchidektDeck | string {
  if (typeof answer !== 'object' || answer === null)
    return `deck ${id}: the answer is not an object`;
  const {
    name,
    cards,
    categories: deckCategories,
  } = answer as {
    name?: unknown;
    cards?: unknown;
    categories?: unknown;
  };
  if (typeof name !== 'string' || name.trim() === '') return `deck ${id}: the answer has no name`;
  if (!Array.isArray(cards)) return `deck ${id}: the answer has no cards`;
  // Archidekt says for each category of the deck whether it counts towards the deck (`includedInDeck`): the sideboard and the maybeboard do not.
  const notInDeck = new Set<string>();
  if (Array.isArray(deckCategories)) {
    for (const c of deckCategories as { name?: unknown; includedInDeck?: unknown }[]) {
      if (typeof c?.name !== 'string') continue;
      if (c.includedInDeck === false) notInDeck.add(c.name.toLowerCase());
    }
  }
  const byName = options.precon === false ? BOARDS : OUTSIDE;
  // A board beside the deck (sideboard, maybeboard) is never played in Commander, even when the deck is set to count it.
  const outside = (category: string): boolean =>
    notInDeck.has(category.toLowerCase()) || byName.test(category);
  const commander: string[] = [];
  const main: string[] = [];
  const byCategory = new Map<string, { count: number; left: boolean }>();
  let count = 0;
  for (const raw of cards as ApiCard[]) {
    const cardName = raw.card?.oracleCard?.name ?? raw.card?.name;
    const quantity = raw.quantity;
    if (typeof cardName !== 'string' || typeof quantity !== 'number' || quantity < 1) continue;
    const categories = Array.isArray(raw.categories) ? raw.categories.map(String) : [];
    // Archidekt files a card under its first category and counts it in the deck by that one alone: a card filed under "Spirits" and
    // also tagged "Maybeboard" is in the deck.
    const left = categories[0] !== undefined && outside(categories[0]);
    const label = cleanExternalText(categories[0] ?? 'no category');
    const held = byCategory.get(label);
    byCategory.set(label, {
      count: (held?.count ?? 0) + quantity,
      left: held?.left === true || left,
    });
    if (left) continue;
    const line = `${quantity}x ${cleanExternalText(cardName)}${printingOf(raw.card)}`;
    (categories.some((c) => /^commander$/i.test(c)) ? commander : main).push(line);
    count += quantity;
  }
  if (count === 0) return `deck ${id}: no card could be read`;
  const sort = (lines: string[]) => lines.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const parts: string[] = [];
  if (commander.length > 0) parts.push(`Commander\n${sort(commander).join('\n')}`);
  parts.push(`Mainboard\n${sort(main).join('\n')}`);
  const breakdown = [...byCategory]
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([label, v]) => `${label} ${v.count}${v.left ? ' (left out)' : ''}`)
    .join(', ');
  return { id, name: cleanExternalText(name), text: parts.join('\n\n'), cards: count, breakdown };
}

/** A deck of an owner's listing: its id and name, enough to fetch it and to tell it from a saved deck. */
export interface ArchidektDeckSummary {
  readonly id: number;
  readonly name: string;
}

/** One page of an owner listing (`/api/decks/v3/?ownerUsername=<name>`): its decks and whether another page follows, or a message. */
export function archidektListingFromApi(
  answer: unknown,
): { readonly decks: readonly ArchidektDeckSummary[]; readonly more: boolean } | string {
  if (typeof answer !== 'object' || answer === null) return 'the answer is not an object';
  const { results, next, message } = answer as {
    results?: unknown;
    next?: unknown;
    message?: unknown;
  };
  if (!Array.isArray(results)) return 'the answer has no list of decks';
  // An unknown name answers an empty list and says so.
  if (results.length === 0 && typeof message === 'string' && message.trim() !== '')
    return cleanExternalText(message);
  return { decks: publicEntries(results), more: typeof next === 'string' && next !== '' };
}

/** The public entries (decks or folders) of a list: an id, a name, not private; anything else is left out. */
function publicEntries(list: readonly unknown[]): ArchidektDeckSummary[] {
  const out: ArchidektDeckSummary[] = [];
  for (const raw of list as { id?: unknown; name?: unknown; private?: unknown }[]) {
    if (typeof raw?.id !== 'number' || !Number.isInteger(raw.id) || raw.id < 1) continue;
    if (typeof raw.name !== 'string' || raw.name.trim() === '' || raw.private === true) continue;
    out.push({ id: raw.id, name: cleanExternalText(raw.name) });
  }
  return out;
}

/** One page of a folder (`/api/decks/folders/<id>/`): its name, its public decks and subfolders, and whether another page follows. */
export interface ArchidektFolderPage {
  readonly name: string;
  readonly decks: readonly ArchidektDeckSummary[];
  readonly subfolders: readonly ArchidektDeckSummary[];
  readonly more: boolean;
}

/** A page of a folder answer, or a message that says what is wrong with it. A private folder is a message. */
export function archidektFolderFromApi(answer: unknown): ArchidektFolderPage | string {
  if (typeof answer !== 'object' || answer === null) return 'the answer is not an object';
  const {
    name,
    decks,
    subfolders,
    next,
    private: hidden,
    error,
  } = answer as {
    name?: unknown;
    decks?: unknown;
    subfolders?: unknown;
    next?: unknown;
    private?: unknown;
    error?: unknown;
  };
  if (typeof error === 'string' && error.trim() !== '') return cleanExternalText(error);
  if (hidden === true) return 'the folder is private';
  if (!Array.isArray(decks)) return 'the answer has no list of decks';
  return {
    name: typeof name === 'string' && name.trim() !== '' ? cleanExternalText(name) : 'Folder',
    decks: publicEntries(decks),
    subfolders: Array.isArray(subfolders) ? publicEntries(subfolders) : [],
    more: typeof next === 'string' && next !== '',
  };
}
