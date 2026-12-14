/**
 * The plain-words prompt of a search decision (CR 701.23): what to look for, and where the cards
 * found go, in the order the player chooses them. For example:
 * "Choose up to two basic land cards; the first goes onto the battlefield tapped, the second into
 * your hand."
 */
import type { Effect, ObjectFilter } from '../ast/types';
import type { Color } from '../characteristics';

type SearchEffect = Extract<Effect, { kind: 'search' }>;

const NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const ORDINALS = [
  'zeroth',
  'first',
  'second',
  'third',
  'fourth',
  'fifth',
  'sixth',
  'seventh',
  'eighth',
  'ninth',
];

const COLOR_NAMES: Readonly<Record<Color, string>> = {
  W: 'white',
  U: 'blue',
  B: 'black',
  R: 'red',
  G: 'green',
};

const numberWord = (n: number): string => NUMBERS[n] ?? String(n);
const ordinalWord = (n: number): string => ORDINALS[n] ?? `number ${n}`;

/** The describing words of one filter without its `anyOf`: "nonland green basic Forest creature". */
function words(f: ObjectFilter): string[] {
  return [
    ...(f.notTypes ?? []).map((t) => `non${t}`),
    ...(f.colors ?? []).map((c) => COLOR_NAMES[c]),
    ...(f.supertypes ?? []),
    ...(f.subtypes ?? []),
    ...(f.types ?? []),
  ];
}

const PERMANENT_TYPES = ['artifact', 'battle', 'creature', 'enchantment', 'land', 'planeswalker'];

/** "A, B or C" for a list: "or" before the last, commas between the others. */
function orList(items: readonly string[]): string {
  if (items.length <= 2) return items.join(' or ');
  return `${items.slice(0, -1).join(', ')}, or ${items[items.length - 1]}`;
}

/**
 * "basic land", "artifact or enchantment", "snow permanent, legendary, or Saga", "" for any card. A member that has a choice of its own
 * ("snow" and any of the six permanent types, D-260) is described by its own words; the six permanent types together are "permanent".
 */
export function describeFilter(f: ObjectFilter): string {
  const members = f.anyOf;
  const permanent =
    members !== undefined &&
    members.length === PERMANENT_TYPES.length &&
    PERMANENT_TYPES.every((t) => members.some((m) => m.types?.length === 1 && m.types[0] === t));
  const own = [...words(f), ...(permanent ? ['permanent'] : [])].join(' ');
  if (members === undefined || permanent) return own;
  const alternatives = members.map(describeFilter).filter((w) => w !== '');
  return [own, orList(alternatives)].filter((w) => w !== '').join(' ');
}

function whereWords(d: SearchEffect['destinations'][number]): string {
  switch (d.zone) {
    case 'battlefield':
      return d.tapped === true ? 'onto the battlefield tapped' : 'onto the battlefield';
    case 'hand':
      return 'into your hand';
    case 'graveyard':
      return 'into your graveyard';
    case 'library':
      return 'on top of your library';
    case 'exile':
      return 'is exiled';
    default: {
      const unreachable: never = d.zone;
      return unreachable;
    }
  }
}

/** The clause for the cards from index `start` on that one destination takes (verb on the first). */
function clause(
  search: SearchEffect,
  index: number,
  start: number,
): { text: string; taken: number } {
  const d = search.destinations[index];
  if (d === undefined) return { text: '', taken: 0 };
  const left = search.max - start;
  const taken = d.count === 'rest' ? left : d.count;
  const verb = index === 0 ? (taken === 1 ? ' goes' : ' go') : '';
  let who: string;
  if (taken === 1 && search.max === 1) who = 'it';
  else if (taken === 1) who = `the ${ordinalWord(start + 1)}`;
  else if (d.count === 'rest') who = 'the rest';
  else who = `the ${start === 0 ? 'first' : 'next'} ${numberWord(taken)}`;
  return { text: `${who}${verb} ${whereWords(d)}`, taken };
}

/** The prompt of a search decision. */
export function describeSearch(search: SearchEffect): string {
  const what = describeFilter(search.filter);
  const sharing = search.sharedLandType === true ? ' that share a land type' : '';
  const named = search.filter.named === undefined ? '' : ` named ${search.filter.named}`;
  if (search.totalManaValue !== undefined) {
    const place = search.destinations[0];
    const where = place === undefined ? '' : `; they go ${whereWords(place)}`;
    const shuffle = search.shuffle ? ' Then your library is shuffled.' : '';
    return `Choose any number of ${what === '' ? '' : `${what} `}cards with total mana value ${search.totalManaValue} or less${where}.${shuffle}`;
  }
  if (search.anyNumber === true) {
    const place = search.destinations[0];
    const where = place === undefined ? '' : `; they go ${whereWords(place)}`;
    const shuffle = search.shuffle ? ' Then your library is shuffled.' : '';
    return `Choose any number of ${what === '' ? '' : `${what} `}cards${where}.${shuffle}`;
  }
  // CR 202.1 (Urza's Saga): "with mana cost {0} or {1}": the costs a card must have, which the player cannot tell from the card type alone.
  const costs =
    search.filter.manaCostOneOf === undefined
      ? ''
      : ` with mana cost ${orList(search.filter.manaCostOneOf.map((c) => c.map((s) => `{${s}}`).join('')))}`;
  const noun = `${what === '' ? '' : `${what} `}${search.max === 1 ? 'card' : 'cards'}${named}${sharing}${costs}`;
  const clauses: string[] = [];
  let start = 0;
  for (let i = 0; i < search.destinations.length; i += 1) {
    const c = clause(search, i, start);
    clauses.push(c.text);
    start += c.taken;
  }
  const reveal = search.reveal ? ' The cards you find are revealed.' : '';
  // D-405 (CR 701.24b): a card put on top is left out of the shuffle, which comes first.
  const onTop = search.destinations.some((d) => d.zone === 'library');
  const shuffle = !search.shuffle
    ? ''
    : onTop
      ? ' The rest of your library is shuffled first.'
      : ' Then your library is shuffled.';
  // CR 701.23a: the zones searched when it is more than the library.
  const zones =
    search.zones === undefined
      ? ''
      : ` (from your ${orList(search.zones).replace(/ or /gu, ' and/or ')})`;
  return `Choose up to ${numberWord(search.max)} ${noun}${zones}; ${clauses.join(', ')}.${reveal}${shuffle}`;
}
