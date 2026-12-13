// "At the beginning of your end step, you may pay {2} and sacrifice this creature. If you do, create a Treasure token." (Canoptek Wraith's payment; the card here is SYNTHETIC, the real one
// is read by packages/cards/test/parser-pay-sacrifice-this.test.ts).
// Pins: CR 701.21a (the permanent itself is sacrificed), CR 118.3 (a cost that can't be paid is not paid), CR 608.2c ("If you do"), CR 101.4 (three seats).
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const KEEPER = 'SYNTHETIC Self Toll Keeper';
const LIBRARY = Array.from({ length: 8 }, () => 'Plains');

const keeper = singleFaceCard({
  name: KEEPER,
  manaCost: ['1'],
  types: ['creature'],
  colors: [],
  colorIdentity: [],
  power: 1,
  toughness: 1,
  oracleText:
    'At the beginning of your end step, you may pay {2} and sacrifice this creature. If you do, create a Treasure token.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'endStep', whose: 'you' },
      effect: {
        kind: 'mayPay',
        cost: [
          { kind: 'mana', symbols: ['2'] },
          { kind: 'sacrifice', what: { kind: 'this' } },
        ],
        effect: { kind: 'createToken', token: { kind: 'preset', preset: 'Treasure' }, count: 1 },
      },
    },
  ],
} as never);

const start = () =>
  scenario({ seats: 3 })
    .define(keeper)
    .seat(0)
    .library(...LIBRARY)
    .battlefield('Plains', 'Plains', 'Plains', KEEPER)
    .seat(1)
    .library(...LIBRARY)
    .seat(2)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

describe('"you may pay {2} and sacrifice this creature. If you do, ..." (CR 701.21a, 608.2c)', () => {
  test('the card is valid', () => {
    expect(validateCard(keeper)).toEqual([]);
  });

  test('paying sacrifices the creature itself and creates the Treasure', () => {
    const g = start();
    g.advanceTo('end');
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.act(0).payAuto();
    g.passAll();
    g.expect.zone(KEEPER, 'graveyard', { seat: 0 });
    g.expect.zone('Treasure', 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('declining keeps the creature and creates nothing', () => {
    const g = start();
    g.advanceTo('end');
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.expect.zone(KEEPER, 'battlefield', { seat: 0 });
    g.expect.noObject('Treasure');
  });
});
