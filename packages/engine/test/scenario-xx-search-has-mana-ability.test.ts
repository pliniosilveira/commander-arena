// "Search your library for an artifact card with a mana ability or a basic land card, reveal it, put it into your hand, then shuffle" (Moonsilver Key; CR 701.23, 605.1a).
// Pins: `ObjectFilter.hasManaAbility` (an artifact card whose printed abilities include a mana ability, activated or a triggered one that is a mana ability, CR 605.1a, 605.1b) inside an
// `anyOf` with a basic land; a card without a mana ability is not offered; the search is for a quality, so it may find nothing (CR 701.23b); the card is revealed and goes to the hand.
// Cards are SYNTHETIC (this file) plus the real Plains and Forest.
import { describe, expect, test } from 'vitest';
import type { Ability, ObjectFilter } from '../src/ast/types';
import { validateCard } from '../src/index';
import { matchesFilter } from '../src/rules/select';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const TUTOR = 'SYNTHETIC Key Tutor';
const ROCK = 'SYNTHETIC Mana Rock'; // {T}: Add {G}.
const ECHO = 'SYNTHETIC Mana Echo'; // a triggered mana ability
const PLAIN = 'SYNTHETIC Plain Relic';
const TICKER = 'SYNTHETIC Ticker'; // {T}: gain 1 life, not a mana ability
const CREATURE = 'SYNTHETIC Mana Dork'; // a creature with a mana ability: not an artifact
const FILLER = Array.from({ length: 6 }, () => 'Plains');

const FILTER: ObjectFilter = {
  anyOf: [
    { types: ['artifact'], hasManaAbility: true },
    { types: ['land'], supertypes: ['basic'] },
  ],
};

const tutor = singleFaceCard({
  name: TUTOR,
  manaCost: ['1', 'W'],
  types: ['sorcery'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText:
    'Search your library for an artifact card with a mana ability or a basic land card, reveal it, put it into your hand, then shuffle.',
  spell: {
    effect: {
      kind: 'search',
      player: { kind: 'you' },
      filter: FILTER,
      max: 1,
      destinations: [{ zone: 'hand', count: 1 }],
      reveal: true,
      shuffle: true,
    },
  },
});

const permanent = (name: string, types: ('artifact' | 'creature')[], abilities: Ability[]) =>
  singleFaceCard({
    name,
    manaCost: ['1'],
    types,
    colors: [],
    colorIdentity: [],
    oracleText: '',
    abilities,
    ...(types.includes('creature') ? { power: 1, toughness: 1 } : {}),
  });

const cards = [
  permanent(
    ROCK,
    ['artifact'],
    [{ kind: 'mana', cost: [{ kind: 'tap' }], production: { kind: 'fixed', mana: ['G'] } }],
  ),
  permanent(
    ECHO,
    ['artifact'],
    [
      {
        kind: 'triggered',
        trigger: { kind: 'tappedForMana', what: { types: ['land'] }, by: 'tapper' },
        effect: { kind: 'addMana', mana: { kind: 'fixed', mana: ['G'] } },
      },
    ],
  ),
  permanent(PLAIN, ['artifact'], []),
  permanent(
    TICKER,
    ['artifact'],
    [
      {
        kind: 'activated',
        cost: [{ kind: 'tap' }],
        effect: { kind: 'gainLife', amount: 1, player: { kind: 'you' } },
      },
    ],
  ),
  permanent(
    CREATURE,
    ['creature'],
    [{ kind: 'mana', cost: [{ kind: 'tap' }], production: { kind: 'fixed', mana: ['G'] } }],
  ),
];

function build(libraryNames: string[]) {
  let b = scenario({ seats: 3 }).define(tutor);
  for (const c of cards) b = b.define(c);
  const s = b.seat(0).hand(TUTOR).battlefield('Plains', { count: 2 });
  for (const name of libraryNames) s.library(name, { label: name });
  s.library(...FILLER);
  return s
    .seat(1)
    .library(...FILLER)
    .seat(2)
    .library(...FILLER)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
}

describe('"an artifact card with a mana ability or a basic land card" (CR 605.1a, 701.23)', () => {
  test('the cards and the tutor are valid', () => {
    for (const c of [tutor, ...cards]) expect(validateCard(c)).toEqual([]);
  });

  test('a card with a mana ability, activated or triggered, matches; others do not', () => {
    const g = build([ROCK, ECHO, PLAIN, TICKER, CREATURE]);
    const matches = (name: string) => {
      const o = g.state.objects[g.id(name)];
      if (o === undefined) throw new Error(name);
      return matchesFilter(
        g.state,
        o,
        { zone: 'library', ...FILTER },
        { controller: 0, source: null },
      );
    };
    expect(matches(ROCK)).toBe(true);
    expect(matches(ECHO)).toBe(true);
    expect(matches(PLAIN)).toBe(false);
    expect(matches(TICKER)).toBe(false);
    expect(matches(CREATURE)).toBe(false);
  });

  test('the search offers the mana artifact and the basic land only, reveals it and puts it into the hand', () => {
    const g = build([ROCK, PLAIN, TICKER, CREATURE]);
    g.act(0).cast(TUTOR, { pay: true });
    g.passAll();
    const pending = g.state.pending;
    if (pending?.kind !== 'chooseCards') throw new Error('expected a search choice');
    expect(pending.legal).toContain(g.id(ROCK));
    for (const out of [PLAIN, TICKER, CREATURE]) expect(pending.legal).not.toContain(g.id(out));
    // The mana artifact and the six basic lands of the filler, nothing else.
    expect(pending.legal).toHaveLength(1 + FILLER.length);
    const mark = g.mark();
    g.act(0).chooseCards(ROCK);
    g.expect.zone(ROCK, 'hand', { seat: 0 });
    g.expect.eventLog(
      [
        { kind: 'librarySearched', seat: 0, found: 1 },
        { kind: 'cardsRevealed' },
        { kind: 'zoneChanged', fromZone: 'library', toZone: 'hand' },
        { kind: 'libraryShuffled', seat: 0 },
      ],
      { since: mark },
    );
    g.expect.invariants();
  });

  test('a basic land may be taken instead', () => {
    const g = build([ROCK]);
    g.act(0).cast(TUTOR, { pay: true });
    g.passAll();
    const pending = g.state.pending;
    if (pending?.kind !== 'chooseCards') throw new Error('expected a search choice');
    const land = pending.legal.find((id) => id !== g.id(ROCK));
    if (land === undefined) throw new Error('no basic land offered');
    g.act(0).chooseCards(land);
    const hand = g.state.seats[0]?.hand ?? [];
    expect(hand).toHaveLength(1);
    const [taken] = hand;
    if (taken === undefined) throw new Error('nothing in hand');
    expect(g.state.objects[taken]?.zone).toBe('hand');
    g.expect.zone(ROCK, 'library', { seat: 0 });
  });

  test('a quality is searched for, so the player may find nothing (CR 701.23b)', () => {
    let b = scenario({ seats: 3 }).define(tutor);
    for (const c of cards) b = b.define(c);
    const g = b
      .seat(0)
      .hand(TUTOR)
      .battlefield('Plains', { count: 2 })
      .library(PLAIN, TICKER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(TUTOR, { pay: true });
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('chooseCards');
    g.expect.invariants();
  });
});
