// "Search your library for a basic Plains card and reveal it. If an opponent controls more lands than you, put it onto the battlefield tapped. Otherwise, put it into your hand. Then
// shuffle." (Stoic Farmer; `search.mayPut.mandatory`). Pins: CR 701.23a (search), CR 701.20a (reveal), CR 608.2c (the condition is read as the instruction comes up, and the card goes where the
// text says, with nobody asked), CR 701.24a (shuffle), and that "an opponent" holds with any number of opponents. Cards: a SYNTHETIC sorcery defined here, the real Plains.
import { describe, expect, test } from 'vitest';
import { singleFaceCard } from './dsl-helpers';
import { scenario } from '../src/testing/index';

const FETCH = 'SYNTHETIC Mandatory Fetch';

const fetch = singleFaceCard({
  name: FETCH,
  manaCost: ['W'],
  types: ['sorcery'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText: 'Search...',
  abilities: [],
  spell: {
    effect: {
      kind: 'search',
      player: { kind: 'you' },
      filter: { subtypes: ['Plains'] },
      max: 1,
      destinations: [{ zone: 'hand', count: 1 }],
      mayPut: {
        condition: {
          kind: 'amountIs',
          amount: { kind: 'opponentsWithMore', stat: 'lands' },
          compare: { cmp: 'atLeast', value: 1 },
        },
        tapped: true,
        mandatory: true,
      },
      reveal: true,
      shuffle: true,
    },
  },
});

const found = (g: ReturnType<typeof play>) => g.state.objects[g.id('found')];

const play = (mine: number, theirs: readonly number[]) => {
  let b = scenario({ seats: theirs.length + 1 })
    .define(fetch)
    .seat(0)
    .hand(FETCH)
    .battlefield('Plains', { count: mine })
    .library('Plains', { label: 'found' })
    .library('Forest', 'Forest')
    .seat(1)
    .battlefield('Forest', { count: theirs[0] ?? 0 })
    .library('Forest', 'Forest');
  if (theirs.length > 1) {
    b = b
      .seat(2)
      .battlefield('Forest', { count: theirs[1] ?? 0 })
      .library('Forest', 'Forest');
  }
  const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
  g.act(0).cast(FETCH, { pay: true });
  g.passAll();
  g.act(0).chooseCards('found');
  return g;
};

describe('a search whose card is put onto the battlefield when an opponent has more lands', () => {
  test('an opponent with more lands: the card enters tapped and nobody is asked (CR 608.2c)', () => {
    const g = play(2, [3]);
    expect(g.state.pending?.kind).toBe('priority');
    expect(found(g)).toMatchObject({ zone: 'battlefield', tapped: true });
    g.expect.invariants();
  });

  test('no opponent with more lands, equal included: the card goes into the hand', () => {
    const g = play(3, [3]);
    expect(g.state.pending?.kind).toBe('priority');
    expect(found(g)).toMatchObject({ zone: 'hand', controller: 0 });
    g.expect.invariants();
  });

  test('with two opponents one of them having more is enough', () => {
    const g = play(2, [1, 3]);
    expect(found(g)).toMatchObject({ zone: 'battlefield', tapped: true });
  });

  test('with two opponents none having more: the hand', () => {
    const g = play(2, [1, 2]);
    expect(found(g)).toMatchObject({ zone: 'hand', controller: 0 });
  });
});
