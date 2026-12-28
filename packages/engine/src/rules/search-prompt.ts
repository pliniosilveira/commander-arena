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
  // "a red or white instant card" (CR 105.1): members that only name a color are said before the card words.
  const colorMembers =
    members !== undefined &&
    members.length >= 2 &&
    members.every((m) => Object.keys(m).every((k) => k === 'colors' || k === 'raw')) &&
    members.every((m) => m.colors?.length === 1);
  if (colorMembers) {
    const colors = members.map((m) => COLOR_NAMES[(m.colors ?? [])[0] as Color]);
    const { anyOf: _members, ...rest } = f;
    void _members;
    return [orList(colors), describeFilter(rest)].filter((w) => w !== '').join(' ');
  }
  const permanent =
    members !== undefined &&
    members.length === PERMANENT_TYPES.length &&
    PERMANENT_TYPES.every((t) => members.some((m) => m.types?.length === 1 && m.types[0] === t));
  const own = [...words(f), ...(permanent ? ['permanent'] : [])].join(' ');
  if (members === undefined || permanent) return own;
  const alternatives = members.map(describeFilter).filter((w) => w !== '');
  return [own, orList(alternatives)].filter((w) => w !== '').join(' ');
}

/** " with a +1/+1 counter" for a card that enters with counters (CR 122.6). */
function counterWords(d: SearchEffect['destinations'][number]): string {
  const w = d.withCounters;
  if (w === undefined) return '';
  const kinds = [w, ...(w.also ?? [])];
  return ` with ${kinds.map((k) => (k.count === 1 ? `a ${k.counter} counter` : `${numberWord(k.count)} ${k.counter} counters`)).join(' and ')}`;
}

function whereWords(d: SearchEffect['destinations'][number]): string {
  switch (d.zone) {
    case 'battlefield':
      return `${d.tapped === true ? 'onto the battlefield tapped' : 'onto the battlefield'}${counterWords(d)}`;
    case 'hand':
      return 'into your hand';
    case 'graveyard':
      return 'into your graveyard';
    case 'library':
      return 'on top of your library';
    case 'exile':
      return 'is exiled';
    case 'cast':
      return 'is cast without paying its mana cost';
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

/** The words after the noun of a search that narrow the cards: "that share a land type", "named X", "with mana cost {0} or {1}". */
function qualifiers(search: SearchEffect): { sharing: string; named: string; costs: string } {
  return {
    sharing: search.sharedLandType === true ? ' that share a land type' : '',
    named: search.filter.named === undefined ? '' : ` named ${search.filter.named}`,
    // CR 202.1 (Urza's Saga): "with mana cost {0} or {1}": the costs a card must have, which the player cannot tell from the card type alone.
    costs:
      search.filter.manaCostOneOf === undefined
        ? ''
        : ` with mana cost ${orList(search.filter.manaCostOneOf.map((c) => c.map((s) => `{${s}}`).join('')))}`,
  };
}

/**
 * The prompt of a search whose cards found are exiled (`ChooseCardsDecision.foundExiled`, Opposition Agent, CR 701.23, 609.4b): how many and which cards, then that they are exiled
 * instead of going where the effect says. The player is told who may play them in the decision's own words, not here.
 */
function describeExiledSearch(search: SearchEffect): string {
  const what = describeFilter(search.filter);
  const { sharing, named, costs } = qualifiers(search);
  const cards = `${what === '' ? '' : `${what} `}cards`;
  const quantity =
    search.totalManaValue !== undefined
      ? `any number of ${cards} with total mana value ${search.totalManaValue} or less`
      : search.anyNumber === true
        ? `any number of ${cards}`
        : `up to ${numberWord(search.max)} ${what === '' ? '' : `${what} `}${search.max === 1 ? 'card' : 'cards'}${named}${sharing}${costs}`;
  const zones =
    search.zones === undefined
      ? ''
      : ` (from their ${orList(search.zones).replace(/ or /gu, ' and/or ')})`;
  // Asked of the controller of the searching player as often as of the player themselves, so no "your".
  const shuffle = search.shuffle ? ' Then the library is shuffled.' : '';
  return `Choose ${quantity}${zones}; the cards found are exiled instead.${shuffle}`;
}

/** The prompt of a search decision; with `exiled`, of one whose cards found are exiled (`foundExiled`). */
export function describeSearch(search: SearchEffect, exiled = false): string {
  if (exiled) return describeExiledSearch(search);
  const what = describeFilter(search.filter);
  // CR 608.2g, 118.9 (Sunforger): the one card found is cast, not put anywhere.
  if (search.destinations[0]?.zone === 'cast') {
    const value = search.filter.manaValue;
    const limit =
      value === undefined || (value.cmp !== 'atMost' && value.cmp !== 'atLeast')
        ? ''
        : ` with mana value ${value.value} or ${value.cmp === 'atMost' ? 'less' : 'greater'}`;
    const shuffle = search.shuffle ? ' Then your library is shuffled.' : '';
    return `Choose up to one ${what === '' ? '' : `${what} `}card${limit}; cast it without paying its mana cost.${shuffle}`;
  }
  const { sharing, named, costs } = qualifiers(search);
  if (search.totalManaValue !== undefined) {
    const place = search.destinations[0];
    const where = place === undefined ? '' : `; they go ${whereWords(place)}`;
    const shuffle = search.shuffle ? ' Then your library is shuffled.' : '';
    return `Choose any number of ${what === '' ? '' : `${what} `}cards with total mana value ${search.totalManaValue} or less${where}.${shuffle}`;
  }
  if (search.anyNumber === true) {
    const place = search.destinations[0];
    const where =
      place === undefined
        ? ''
        : place.zone === 'exile'
          ? '; they are exiled'
          : `; they go ${whereWords(place)}`;
    const shuffle = search.shuffle ? ' Then your library is shuffled.' : '';
    return `Choose any number of ${what === '' ? '' : `${what} `}cards${where}.${shuffle}`;
  }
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
