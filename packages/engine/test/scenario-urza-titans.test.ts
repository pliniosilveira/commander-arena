// A read ahead Saga whose chapters are "Scry 4, then you may reveal the top card of your library. If a planeswalker card is revealed this way, put it into your hand.", "You may put a
// planeswalker card with mana value 6 or less from your hand onto the battlefield." and "You may activate the loyalty abilities of planeswalkers you control twice this turn rather than
// only once." (Urza Assembles the Titans shape): `scry`, then the engine's `may` of `revealTop`; an optional `moveToZone` of a `choose` from the hand; and
// `yourPlaneswalkersLoyaltyTimesThisTurn`.
// Pins: CR 702.155a, 714.3b (read ahead), CR 701.22a (Scry), CR 701.20a (Reveal), CR 608.2c, 608.2d (the "you may" of the reveal, asked as it resolves), CR 606.3 (one loyalty activation a turn
// for each permanent), CR 611.2c (a rules-modifying effect covers a planeswalker that comes later in the turn), CR 714.4 (the Saga is sacrificed after its last chapter), and the rulings of
// 2022-09-09 (the same ability twice or two abilities; several such effects are not added up). Cards: SYNTHETIC, defined here, and real basic lands.
import { describe, expect, test } from 'vitest';
import type { Ability } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import type { CardDefinition } from '../src/cards/definition';
import { singleFace } from '../src/cards/fixtures/helpers';
import { scenario } from '../src/testing/index';

const SAGA = 'SYNTHETIC Assembling Saga';
const SIX = 'SYNTHETIC Six Walker';
const SEVEN = 'SYNTHETIC Seven Walker';
const LATE = 'SYNTHETIC Late Walker';

const sagaBase: CardDefinition = singleFace({
  name: SAGA,
  manaCost: ['3', 'W', 'W'],
  supertypes: [],
  types: ['enchantment'],
  subtypes: ['Saga'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText:
    'Read ahead\nI — Scry 4, then you may reveal the top card of your library. If a planeswalker card is revealed this way, put it into your hand.\nII — You may put a planeswalker card with mana value 6 or less from your hand onto the battlefield.\nIII — You may activate the loyalty abilities of planeswalkers you control twice this turn rather than only once.',
  abilities: [
    { kind: 'keyword', keyword: { kind: 'readAhead' } },
    {
      kind: 'triggered',
      trigger: { kind: 'chapter', from: 1, to: 1 },
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'scry', count: 4 },
          {
            kind: 'may',
            effect: {
              kind: 'revealTop',
              player: { kind: 'you' },
              ifMatches: { types: ['planeswalker'] },
              to: 'hand',
            },
          },
        ],
      },
    },
    {
      kind: 'triggered',
      trigger: { kind: 'chapter', from: 2, to: 2 },
      effect: {
        kind: 'moveToZone',
        objects: {
          kind: 'choose',
          filter: {
            zone: 'hand',
            types: ['planeswalker'],
            controller: 'you',
            manaValueAtMost: 6,
          },
        },
        to: 'battlefield',
      },
      optional: true,
    },
    {
      kind: 'triggered',
      trigger: { kind: 'chapter', from: 3, to: 3 },
      effect: { kind: 'yourPlaneswalkersLoyaltyTimesThisTurn', times: 2 },
    },
  ] as Ability[],
});
const sagaFace = sagaBase.faces[0];
if (sagaFace === undefined) throw new Error('no face');
const saga: CardDefinition = {
  ...sagaBase,
  layout: 'saga',
  faces: [{ ...sagaFace, finalChapter: 3 }],
};

const walker = (name: string, manaCost: string[]): CardDefinition =>
  singleFace({
    name,
    manaCost,
    supertypes: ['legendary'],
    types: ['planeswalker'],
    subtypes: ['Urza'],
    colors: ['W'],
    colorIdentity: ['W'],
    loyalty: 3,
    oracleText: '+1: You gain 1 life.\n0: Draw a card.',
    abilities: [
      {
        kind: 'activated',
        cost: [{ kind: 'loyalty', change: 1 }],
        effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
        timing: 'sorcery',
      },
      {
        kind: 'activated',
        cost: [{ kind: 'loyalty', change: 0 }],
        effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
        timing: 'sorcery',
      },
    ] as Ability[],
  });

const six = walker(SIX, ['4', 'W', 'W']);
const seven = walker(SEVEN, ['5', 'W', 'W']);
const late = walker(LATE, ['W']);

const PLAINS = Array.from({ length: 12 }, () => 'Plains');
const FILLER = Array.from({ length: 10 }, () => 'Island');

type Build = ReturnType<typeof scenario>;

const table = (seat0: (b: Build) => Build) =>
  seat0(scenario({ seats: 3 }).define(saga).define(six).define(seven).define(late).seat(0))
    .seat(1)
    .library(...FILLER)
    .seat(2)
    .library(...FILLER)
    .at('precombatMain', { active: 0 })
    .build();

type Game = ReturnType<typeof table>;

/** Casts the Saga and reads ahead to `chapter`; the chapter's ability is then on the stack. */
function castReading(g: Game, chapter: '1' | '2' | '3', card: string = SAGA): void {
  g.act(0).cast(card, { pay: true });
  g.passAll();
  g.act(0).chooseOption(chapter);
}

describe('the cards are valid', () => {
  test('the Saga and the walkers', () => {
    expect(validateCard(saga)).toEqual([]);
    expect(validateCard(six)).toEqual([]);
  });

  test('a number of activations below 2 is refused', () => {
    const face = saga.faces[0];
    if (face === undefined) throw new Error('no face');
    const once = {
      ...saga,
      faces: [
        {
          ...face,
          abilities: face.abilities.map((a) =>
            a.kind === 'triggered' && a.trigger.kind === 'chapter' && a.trigger.from === 3
              ? { ...a, effect: { kind: 'yourPlaneswalkersLoyaltyTimesThisTurn', times: 1 } }
              : a,
          ),
        },
      ],
    } as CardDefinition;
    expect(validateCard(once).length).toBeGreaterThan(0);
  });
});

describe('chapter I: scry 4, then you may reveal the top card; a planeswalker card goes to the hand', () => {
  const chapterOne = () =>
    table((b) =>
      b
        .hand(SAGA)
        .battlefield(...PLAINS)
        .library('Island', { label: 'a' })
        .library(SIX, { label: 'w' })
        .library('Forest', { label: 'b' })
        .library('Swamp', { label: 'c' })
        .library('Mountain', { label: 'd' }),
    );

  test('the planeswalker card put on top by the scry is revealed and put into the hand', () => {
    const g = chapterOne();
    castReading(g, '1');
    g.passAll();
    g.expect.pending('arrangeCards', 0);
    g.act(0).arrange({ top: ['w', 'a'], other: ['b', 'c'] });
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.expect.zone(SIX, 'hand', { seat: 0 });
    g.expect.handSize(0, 1);
    expect(g.state.seats[0]?.library[0]).toBe(g.id('a'));
  });

  test('a card that is not a planeswalker card stays on top of the library', () => {
    const g = chapterOne();
    castReading(g, '1');
    g.passAll();
    g.act(0).arrange({ top: ['a'], other: ['w', 'b', 'c'] });
    g.act(0).accept();
    g.expect.handSize(0, 0);
    expect(g.state.seats[0]?.library[0]).toBe(g.id('a'));
  });

  test('the reveal is optional: declined, the planeswalker card stays on top', () => {
    const g = chapterOne();
    castReading(g, '1');
    g.passAll();
    g.act(0).arrange({ top: ['w'], other: ['a', 'b', 'c'] });
    g.act(0).decline();
    g.expect.handSize(0, 0);
    expect(g.state.seats[0]?.library[0]).toBe(g.id('w'));
  });
});

describe('chapter II: you may put a planeswalker card with mana value 6 or less from your hand onto the battlefield', () => {
  test('a planeswalker card of mana value 6 is put onto the battlefield', () => {
    const g = table((b) =>
      b
        .hand(SAGA, SIX, SEVEN)
        .battlefield(...PLAINS)
        .library(...FILLER),
    );
    castReading(g, '2');
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    // The only card that may be chosen is taken.
    g.expect.zone(SIX, 'battlefield', { seat: 0 });
    g.expect.zone(SEVEN, 'hand', { seat: 0 });
  });

  test('a planeswalker card of mana value 7 cannot be chosen', () => {
    const g = table((b) =>
      b
        .hand(SAGA, SEVEN)
        .battlefield(...PLAINS)
        .library(...FILLER),
    );
    castReading(g, '2');
    g.passAll();
    if (g.state.pending?.kind === 'confirmOptional') g.act(0).accept();
    g.expect.zone(SEVEN, 'hand', { seat: 0 });
    g.expect.pending('priority', 0);
  });

  test('it may be declined', () => {
    const g = table((b) =>
      b
        .hand(SAGA, SIX)
        .battlefield(...PLAINS)
        .library(...FILLER),
    );
    castReading(g, '2');
    g.passAll();
    g.act(0).decline();
    g.expect.zone(SIX, 'hand', { seat: 0 });
  });
});

describe('chapter III: the loyalty abilities of planeswalkers you control twice this turn', () => {
  const chapterThree = (hand: string[] = [SAGA]) =>
    table((b) =>
      b
        .hand(...hand)
        .battlefield(SIX, ...PLAINS)
        .library(...FILLER),
    );

  test('without the chapter a second activation is refused', () => {
    const g = chapterThree();
    g.act(0).activate(SIX, { ability: 0 });
    g.passAll();
    g.expect.illegal(0, { activate: SIX, ability: 1 });
  });

  test('two activations of one ability, a third refused; the Saga is gone and the permission stays', () => {
    const g = chapterThree();
    castReading(g, '3');
    g.passAll();
    g.expect.zone(SAGA, 'graveyard', { seat: 0 });
    g.act(0).activate(SIX, { ability: 0 });
    g.passAll();
    g.act(0).activate(SIX, { ability: 0 });
    g.passAll();
    g.expect.counters(SIX, { loyalty: 5 });
    g.expect.illegal(0, { activate: SIX, ability: 0 });
    g.expect.illegal(0, { activate: SIX, ability: 1 });
  });

  test('two different abilities', () => {
    const g = chapterThree();
    castReading(g, '3');
    g.passAll();
    g.act(0).activate(SIX, { ability: 0 });
    g.passAll();
    g.act(0).activate(SIX, { ability: 1 });
    g.passAll();
    g.expect.handSize(0, 1);
    g.expect.illegal(0, { activate: SIX, ability: 0 });
  });

  test('a planeswalker that enters later this turn may also be activated twice (CR 611.2c)', () => {
    const g = chapterThree([SAGA, LATE]);
    castReading(g, '3');
    g.passAll();
    g.act(0).cast(LATE, { pay: true });
    g.passAll();
    g.expect.zone(LATE, 'battlefield', { seat: 0 });
    g.act(0).activate(LATE, { ability: 0 });
    g.passAll();
    g.act(0).activate(LATE, { ability: 0 });
    g.passAll();
    g.expect.illegal(0, { activate: LATE, ability: 1 });
  });

  test('two such effects are not added up: still twice', () => {
    const g = table((b) =>
      b
        .hand(SAGA, { label: 'first' })
        .hand(SAGA, { label: 'second' })
        .battlefield(SIX, ...PLAINS)
        .library(...FILLER),
    );
    castReading(g, '3', 'first');
    g.passAll();
    castReading(g, '3', 'second');
    g.passAll();
    g.act(0).activate(SIX, { ability: 0 });
    g.passAll();
    g.act(0).activate(SIX, { ability: 0 });
    g.passAll();
    g.expect.illegal(0, { activate: SIX, ability: 0 });
  });

  test('the next turn it is back to once', () => {
    const g = chapterThree();
    castReading(g, '3');
    g.passAll();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    expect(g.state.turn.activeSeat).toBe(0);
    g.act(0).activate(SIX, { ability: 0 });
    g.passAll();
    g.expect.illegal(0, { activate: SIX, ability: 0 });
  });

  test('the permission is a rule for the controller of the chapter alone, not for an opponent', () => {
    const g = scenario({ seats: 3 })
      .define(saga)
      .define(six)
      .seat(0)
      .hand(SAGA)
      .battlefield(...PLAINS)
      .library(...FILLER)
      .seat(1)
      .battlefield(SIX)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    castReading(g, '3');
    g.passAll();
    const effect = g.state.continuousEffects.find((e) => e.change.kind === 'loyaltyTimesOfSeat');
    expect(effect?.change).toEqual({ kind: 'loyaltyTimesOfSeat', seat: 0, times: 2 });
  });
});
