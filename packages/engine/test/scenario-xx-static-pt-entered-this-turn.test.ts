// "Creatures you control get +X/+X, where X is the number of creatures that entered the battlefield under your control this turn." (Kinbinding shape): a static +X/+X whose X is
// the engine's `enteredThisTurn` count of the controller of the ability, read each time the characteristics are worked out.
// Pins: CR 611.3a (a static ability's effect is not locked in: it follows the count), CR 613.4c (layer 7c), CR 400.7 (a permanent that entered and left still entered),
// CR 110.2 (under whose control it entered), CR 500.4 / 514 (the turn's count starts again each turn).
// The card is SYNTHETIC, defined here; 3 seats so the count is the controller's own, not the other seats'.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type Ability, type CardDefinition, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const BINDING = 'SYNTHETIC Kin Anthem';
const anthem = (amount: unknown): CardDefinition =>
  singleFace({
    name: BINDING,
    manaCost: ['3', 'W', 'W'],
    types: ['enchantment'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText:
      'SYNTHETIC: Creatures you control get +X/+X, where X is the number of creatures that entered the battlefield under your control this turn.',
    abilities: [
      {
        kind: 'static',
        static: {
          kind: 'modifyPt',
          subject: { kind: 'filter', filter: { types: ['creature'], controller: 'you' } },
          power: amount,
          toughness: amount,
        },
      } as unknown as Ability,
    ],
  });
const COUNT = { kind: 'enteredThisTurn', controller: 'you', types: ['creature'] };
const card = anthem(COUNT);

const BEARS = 'Grizzly Bears'; // {1}{G} 2/2
const bearsOf = (seat: 0 | 1, nth = 0) => ({
  name: BEARS,
  zone: 'battlefield' as const,
  seat,
  nth,
});
const inHand = (seat: 0 | 1) => ({ name: BEARS, zone: 'hand' as const, seat, nth: 0 });
const LIBRARY = Array.from({ length: 6 }, () => 'Forest');

const game = () =>
  scenario({ seats: 3 })
    .define(card)
    .seat(0)
    .library(...LIBRARY)
    .battlefield(BINDING, BEARS, 'Forest', 'Forest', 'Forest', 'Forest')
    .hand(BEARS, BEARS)
    .seat(1)
    .library(...LIBRARY)
    .battlefield('Forest', 'Forest')
    .hand(BEARS)
    .seat(2)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

describe('the count is valid in a static +X/+X', () => {
  test('the card is valid', () => {
    expect(validateCard(card)).toEqual([]);
  });

  test('a characteristic-defining ability does not count entries', () => {
    const cda = singleFace({
      name: 'SYNTHETIC Entry Counter',
      manaCost: ['1'],
      types: ['creature'],
      colors: [],
      colorIdentity: [],
      power: '*',
      toughness: '*',
      oracleText: 'SYNTHETIC',
      abilities: [
        {
          kind: 'static',
          static: { kind: 'characteristicPt', power: COUNT, toughness: COUNT },
        } as unknown as Ability,
      ],
    });
    expect(validateCard(cda).length).toBeGreaterThan(0);
  });
});

describe('creatures you control get +X/+X for each creature that entered under your control this turn', () => {
  test('with no creature entered this turn, X is 0', () => {
    const g = game();
    g.expect.pt(bearsOf(0), 2, 2);
  });

  test('each creature that enters under your control raises X for all your creatures', () => {
    const g = game();
    g.act(0).cast(inHand(0)).pay();
    g.passAll();
    expect(g.find({ name: BEARS, zone: 'battlefield', seat: 0 }).length).toBe(2);
    g.expect.pt(bearsOf(0, 0), 3, 3);
    g.expect.pt(bearsOf(0, 1), 3, 3);
    g.act(0).cast(inHand(0)).pay();
    g.passAll();
    for (const nth of [0, 1, 2]) g.expect.pt(bearsOf(0, nth), 4, 4);
    g.expect.invariants();
  });

  test('a creature that entered under another player does not count, and the count ends with the turn', () => {
    const g = game();
    g.act(0).cast(inHand(0)).pay();
    g.passAll();
    g.advanceTo('precombatMain', { turn: 'next' });
    // Seat 1's turn: seat 0's Bears are back to 2/2, and seat 1's creature entering does not raise them.
    g.expect.pt(bearsOf(0, 0), 2, 2);
    g.act(1).cast(inHand(1)).pay();
    g.passAll();
    g.expect.pt(bearsOf(0, 0), 2, 2);
    g.expect.pt(bearsOf(0, 1), 2, 2);
    g.expect.pt(bearsOf(1), 2, 2);
  });
});
