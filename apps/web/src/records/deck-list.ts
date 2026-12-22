/**
 * The cards of a deck as its record keeps them (issue 1222): the same text for the same cards, however the player's list is laid
 * out and whatever printings it names, so only a change of cards makes a new version. The sideboard and maybeboard are not played
 * and not kept.
 */
import { canonicalDeck, parseDecklist } from '@commander-arena/cards';
import type { CardChange } from './types';

export type { CardChange };

const PLAYED = [
  ['C', 'commander'],
  ['P', 'companion'],
  ['M', 'main'],
] as const;

/** 64-bit FNV-1a in hex. It only has to tell a deck's own lists apart; `crypto.subtle` is missing on a plain-http address. */
export function hashText(text: string): string {
  let hash = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(text)) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n);
  }
  return hash.toString(16).padStart(16, '0');
}

export interface PlayedList {
  readonly key: string;
  /** One card per line: where it is played (C commander, P companion, M main deck), how many, its name. */
  readonly cards: string;
}

export function playedList(decklist: string): PlayedList {
  const deck = canonicalDeck(parseDecklist(decklist));
  const cards = PLAYED.flatMap(([mark, section]) =>
    deck[section].map((card) => `${mark} ${card.count} ${card.name}`),
  ).join('\n');
  return { key: hashText(cards.toLowerCase()), cards };
}

function countsOf(cards: string): Map<string, { name: string; count: number }> {
  const counts = new Map<string, { name: string; count: number }>();
  for (const line of cards.split('\n')) {
    const [, count = '0', name = ''] = /^[CPM] (\d+) (.+)$/.exec(line) ?? [];
    if (name === '') continue;
    const known = counts.get(name.toLowerCase());
    counts.set(name.toLowerCase(), { name, count: (known?.count ?? 0) + Number(count) });
  }
  return counts;
}

const more = (a: string, b: string): CardChange[] => {
  const other = countsOf(b);
  return [...countsOf(a)].flatMap(([key, { name, count }]) => {
    const extra = count - (other.get(key)?.count ?? 0);
    return extra > 0 ? [{ name, count: extra }] : [];
  });
};

/** What changed from one list to the next. A card that only moved, to or from the command zone, is in neither. */
export function cardChanges(
  from: string,
  to: string,
): { readonly added: readonly CardChange[]; readonly removed: readonly CardChange[] } {
  return { added: more(to, from), removed: more(from, to) };
}
