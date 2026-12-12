/** Precons grouped by set, shared by the deck dialog and the Precons page. */
import type { DeckChoice } from '../precons';

export type Group = { key: string; title: string | null; decks: DeckChoice[] };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A sortable date for a deck: its release date, else the first day of its year, else none. */
function releaseKey(deck: DeckChoice): string {
  if (deck.released !== undefined) return deck.released;
  return deck.year === undefined ? '' : `${deck.year}-01-01`;
}

/** "Feb 2022" from a release date; just the year when only the year is known. */
function releaseLabel(key: string, hasMonth: boolean): string {
  if (key === '') return '';
  const month = MONTHS[Number(key.slice(5, 7)) - 1];
  return hasMonth && month !== undefined ? `${month} ${key.slice(0, 4)}` : key.slice(0, 4);
}

/** Precons grouped by set, the most recent release first; decks without a set come last. */
export function groupBySet(decks: readonly DeckChoice[]): Group[] {
  const map = new Map<
    string,
    { set: string | undefined; key: string; hasMonth: boolean; decks: DeckChoice[] }
  >();
  for (const deck of decks) {
    const mapKey = deck.set ?? '';
    let group = map.get(mapKey);
    if (group === undefined) {
      group = { set: deck.set, key: '', hasMonth: false, decks: [] };
      map.set(mapKey, group);
    }
    const key = releaseKey(deck);
    if (key > group.key) group.key = key;
    if (deck.released !== undefined) group.hasMonth = true;
    group.decks.push(deck);
  }
  return [...map.values()]
    .sort((a, b) => {
      if ((a.set === undefined) !== (b.set === undefined)) return a.set === undefined ? 1 : -1;
      if (a.key !== b.key) return a.key < b.key ? 1 : -1;
      return (a.set ?? '').localeCompare(b.set ?? '', 'en', { sensitivity: 'base' });
    })
    .map((g) => {
      const when = releaseLabel(g.key, g.hasMonth);
      const name = g.set ?? 'Other';
      return {
        key: g.set ?? '\u0000other',
        title: when === '' ? name : `${name} · ${when}`,
        decks: g.decks,
      };
    });
}
