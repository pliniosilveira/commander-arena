// "Exile the top card of your library face down and look at it. Create a 2/2 colorless Spirit creature token. When that token leaves the battlefield, put the exiled card into your
// hand." (the shape of Ugin, the Ineffable's +1): `exileTop` with `faceDown` and `lookAt` of the controller's own library, and `createToken.exiledToHandWhenLeaves`.
// Pins: CR 406.3 (a card exiled face down can be examined only as an instruction allows: its controller looked), CR 603.7 and 603.7c (a delayed triggered ability about that token
// only, which triggers once, the first time it leaves; the card it returns is found only while it is still that card in exile), CR 603.7e (the ability is the controller's and works
// after the planeswalker has left), CR 603.6c (any zone: dies, bounced), CR 111.8 (a token that left is gone). The rulings: the card goes to the hand even when Ugin left first; a
// player who gains control of the token can't look at the card; two tokens made at once (a replacement) still exile one card, which the first token to leave returns.
// Cards: SYNTHETIC, defined here, and real fixtures (Murder, Unsummon, SYNTHETIC Borrow Creature).
import { describe, expect, test } from 'vitest';
import type { Ability, Effect, TokenSpec } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import type { CardDefinition } from '../src/cards/definition';
import { loyaltyAbility } from '../src/cards/fixtures/synthetic-planeswalkers';
import type { GameState, ObjectId, SeatId } from '../src/index';
import { scenario } from '../src/testing/index';
import { isFaceDownTo } from '../src/view';
import { singleFaceCard } from './dsl-helpers';

const SPIRIT: TokenSpec = {
  kind: 'custom',
  definition: {
    name: 'Spirit',
    manaCost: null,
    supertypes: [],
    types: ['creature'],
    subtypes: ['Spirit'],
    colors: [],
    power: 2,
    toughness: 2,
    loyalty: null,
    defense: null,
    oracleText: '',
    abilities: [],
  },
};

const plusOne = (count: number): Effect => ({
  kind: 'sequence',
  effects: [
    { kind: 'exileTop', count: 1, faceDown: true, lookAt: true },
    { kind: 'createToken', token: SPIRIT, count, exiledToHandWhenLeaves: true },
  ],
});

const walker = (name: string, count: number): CardDefinition =>
  singleFaceCard({
    name,
    manaCost: ['6'],
    supertypes: ['legendary'],
    types: ['planeswalker'],
    subtypes: ['Ugin'],
    colors: [],
    colorIdentity: [],
    loyalty: 4,
    oracleText:
      '+1: Exile the top card of your library face down and look at it. Create a 2/2 colorless Spirit creature token. When that token leaves the battlefield, put the exiled card into your hand.',
    abilities: [loyaltyAbility(1, plusOne(count)) as Ability],
  });

const WALKER = 'SYNTHETIC Ineffable Walker';
const DOUBLER = 'SYNTHETIC Twin Spirit Walker';
const walkerCard = walker(WALKER, 1);
/** Two tokens from one instruction, as a replacement effect such as Doubling Season would make them (the ruling). */
const doublerCard = walker(DOUBLER, 2);
/** "Destroy target permanent." */
const UNMAKE = 'SYNTHETIC Unmake Permanent';
const unmake = singleFaceCard({
  name: UNMAKE,
  manaCost: ['B'],
  types: ['instant'],
  colors: ['B'],
  colorIdentity: ['B'],
  oracleText: 'Destroy target permanent.',
  spell: {
    targets: [{ id: 't1', what: { kind: 'object', filter: { zone: 'battlefield' } } }],
    effect: { kind: 'destroy', objects: { kind: 'target', id: 't1' } },
  },
});
const BEARS = 'Grizzly Bears';
const FILLER = ['Island', 'Island', 'Island', 'Island'] as const;

const table = (seats: 3 | 4, name = WALKER) => {
  let s = scenario({ seats })
    .define(walkerCard)
    .define(doublerCard)
    .define(unmake)
    .seat(0)
    .library(BEARS, ...FILLER)
    .hand('Murder', 'Unsummon', UNMAKE)
    .battlefield(name, 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Island')
    .seat(1)
    .library(...FILLER)
    .hand('SYNTHETIC Borrow Creature', 'Murder')
    .battlefield('Mountain', 'Mountain', 'Swamp', 'Swamp', 'Swamp');
  for (let seat = 2; seat < seats; seat += 1) s = s.seat(seat as SeatId).library(...FILLER);
  return s.at('precombatMain', { active: 0, turn: 3 }).build();
};

const exiledBears = (state: GameState) =>
  state.exile
    .map((id) => state.objects[id])
    .filter((o) => o !== undefined && o.zone === 'exile' && o.exiledFaceDown === true);

const spirits = (state: GameState): ObjectId[] =>
  Object.values(state.objects)
    .filter((o) => o.zone === 'battlefield' && o.token !== null)
    .map((o) => o.id);

describe('the cards are valid', () => {
  test.each([walkerCard, doublerCard])('$name', (card) => {
    expect(validateCard(card)).toEqual([]);
  });

  test('the return needs the exile of the controller’s own top card right before', () => {
    const bad = walker('SYNTHETIC Bad Walker', 1);
    const face = bad.faces[0];
    if (face === undefined) throw new Error('no face');
    const broken: CardDefinition = {
      ...bad,
      faces: [
        {
          ...face,
          abilities: [
            loyaltyAbility(1, {
              kind: 'createToken',
              token: SPIRIT,
              count: 1,
              exiledToHandWhenLeaves: true,
            }) as Ability,
          ],
        },
      ],
    };
    expect(validateCard(broken).map((i) => i.message)).toEqual([
      expect.stringContaining('right after an exileTop'),
    ]);
  });
});

describe('+1: the card exiled face down and looked at, and the Spirit (CR 406.3)', () => {
  test.each([3, 4] as const)(
    '%i seats: only the controller may look at the exiled card',
    (seats) => {
      const g = table(seats);
      g.act(0).activate(WALKER, { ability: 0 });
      g.passAll();
      const [card] = exiledBears(g.state);
      expect(card?.lookers).toEqual([0]);
      if (card === undefined) throw new Error('nothing exiled');
      expect(isFaceDownTo(g.state, card, 0)).toBe(false);
      for (let seat = 1; seat < seats; seat += 1) {
        expect(isFaceDownTo(g.state, card, seat as SeatId)).toBe(true);
      }
      expect(spirits(g.state)).toHaveLength(1);
      g.expect.counters(WALKER, { loyalty: 5 });
    },
  );
});

describe('"When that token leaves the battlefield, put the exiled card into your hand" (CR 603.7, 603.7c, 603.6c)', () => {
  test('the Spirit dies: the card goes to the controller’s hand, once', () => {
    const g = table(4);
    g.act(0).activate(WALKER, { ability: 0 });
    g.passAll();
    g.act(0).cast('Murder', { targets: [{ name: 'Spirit' }], pay: true });
    g.passAll();
    // The delayed ability goes on the stack and resolves.
    g.passAll();
    g.expect.zone(BEARS, 'hand', { seat: 0 });
    expect(g.state.delayedTriggers).toEqual([]);
  });

  test('the Spirit returned to its owner’s hand (a token that left is gone, CR 111.8): the card still comes back', () => {
    const g = table(3);
    g.act(0).activate(WALKER, { ability: 0 });
    g.passAll();
    g.act(0).cast('Unsummon', { targets: [{ name: 'Spirit' }], pay: true });
    g.passAll();
    g.passAll();
    g.expect.zone(BEARS, 'hand', { seat: 0 });
  });

  test('the ruling: the walker left before the Spirit did, and the card still goes to the hand (CR 603.7e)', () => {
    const g = table(4);
    g.act(0).activate(WALKER, { ability: 0 });
    g.passAll();
    g.act(0).cast(UNMAKE, { targets: [{ name: WALKER }], pay: true });
    g.passAll();
    g.expect.zone(WALKER, 'graveyard', { seat: 0 });
    // Another permanent leaving is not the event: the ability is about the Spirit only.
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    expect(g.state.stack).toEqual([]);
    g.act(0).cast('Murder', { targets: [{ name: 'Spirit' }], pay: true });
    g.passAll();
    g.passAll();
    g.expect.zone(BEARS, 'hand', { seat: 0 });
  });

  test('the ruling: another player gains control of the Spirit and can’t look at the card; when it leaves, the card goes to the walker’s controller', () => {
    const g = table(4);
    g.act(0).activate(WALKER, { ability: 0 });
    g.passAll();
    g.pass(0);
    g.act(1).cast('SYNTHETIC Borrow Creature', { targets: [{ name: 'Spirit' }], pay: true });
    g.passAll();
    const [card] = exiledBears(g.state);
    if (card === undefined) throw new Error('nothing exiled');
    expect(isFaceDownTo(g.state, card, 1)).toBe(true);
    g.pass(0);
    g.act(1).cast('Murder', { targets: [{ name: 'Spirit' }], pay: true });
    g.passAll();
    g.passAll();
    g.expect.zone(BEARS, 'hand', { seat: 0 });
  });

  test('the ruling: two Spirits from one instruction, one card exiled; the first to leave returns it and the second finds nothing', () => {
    const g = table(4, DOUBLER);
    g.act(0).activate(DOUBLER, { ability: 0 });
    g.passAll();
    expect(exiledBears(g.state)).toHaveLength(1);
    const [first, second] = spirits(g.state);
    if (first === undefined || second === undefined) throw new Error('two Spirits expected');
    expect(g.state.delayedTriggers).toHaveLength(2);
    g.act(0).cast('Murder', { targets: [first], pay: true });
    g.passAll();
    g.passAll();
    g.expect.zone(BEARS, 'hand', { seat: 0 });
    expect(g.state.seats[0]?.hand).toHaveLength(3);
    g.act(0).cast('Unsummon', { targets: [second], pay: true });
    g.passAll();
    g.passAll();
    // The second ability found no card in exile (CR 603.7c, 400.7): the hand holds the Bears and nothing else came.
    expect(g.state.seats[0]?.hand).toHaveLength(2);
    g.expect.zone(BEARS, 'hand', { seat: 0 });
  });

  test('an empty library: the Spirit is still created, and no ability waits for it', () => {
    const g = scenario({ seats: 3 })
      .define(walkerCard)
      .seat(0)
      .battlefield(WALKER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).activate(WALKER, { ability: 0 });
    g.passAll();
    expect(spirits(g.state)).toHaveLength(1);
    expect(g.state.delayedTriggers).toEqual([]);
  });
});
