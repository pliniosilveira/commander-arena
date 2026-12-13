// Canoptek Spyder: "Whenever another nontoken artifact creature or Vehicle you control enters, draw a card." Pins: CR 603.6a (the trigger sees the permanent enter), CR 111.1 and 205.3g
// (nontoken; Vehicle is an artifact subtype), CR 603.2 (only permanents of its controller). The cards are SYNTHETIC.
import { describe, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { scenario } from '../src/testing/index';

const SPYDER = singleFace({
  name: 'SYNTHETIC Claw Spyder',
  manaCost: ['1'],
  types: ['artifact', 'creature'],
  subtypes: ['Necron'],
  colors: [],
  colorIdentity: [],
  power: 1,
  toughness: 1,
  oracleText:
    'SYNTHETIC: whenever another nontoken artifact creature or Vehicle you control enters, draw a card.',
  abilities: [
    {
      kind: 'triggered',
      trigger: {
        kind: 'entersBattlefield',
        what: {
          token: false,
          other: true,
          controller: 'you',
          anyOf: [{ types: ['artifact', 'creature'] }, { subtypes: ['Vehicle'] }],
        },
      },
      effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
    },
  ],
});
const BOT = singleFace({
  name: 'SYNTHETIC Scarab Bot',
  manaCost: ['1'],
  types: ['artifact', 'creature'],
  subtypes: ['Necron'],
  colors: [],
  colorIdentity: [],
  power: 1,
  toughness: 1,
  oracleText: '',
  abilities: [],
});
const CART = singleFace({
  name: 'SYNTHETIC Cart',
  manaCost: ['1'],
  types: ['artifact'],
  subtypes: ['Vehicle'],
  colors: [],
  colorIdentity: [],
  oracleText: '',
  abilities: [],
});
const TRINKET = singleFace({
  name: 'SYNTHETIC Trinket',
  manaCost: ['1'],
  types: ['artifact'],
  subtypes: [],
  colors: [],
  colorIdentity: [],
  oracleText: '',
  abilities: [],
});

function build(extra: string[]) {
  return scenario()
    .define(SPYDER)
    .define(BOT)
    .define(CART)
    .define(TRINKET)
    .seat(0)
    .hand(...extra)
    .library('Mountain', 'Mountain', 'Mountain')
    .battlefield(SPYDER.name, 'Mountain', 'Mountain', 'Mountain')
    .seat(1)
    .build();
}

describe('another nontoken artifact creature or Vehicle you control enters (CR 603.6a)', () => {
  test('an artifact creature draws a card', () => {
    const g = build([BOT.name]);
    g.act(0).cast(BOT.name, { pay: true });
    g.passAll();
    g.expect.handSize(0, 1);
    g.expect.invariants();
  });

  test('a Vehicle that is no creature draws a card', () => {
    const g = build([CART.name]);
    g.act(0).cast(CART.name, { pay: true });
    g.passAll();
    g.expect.handSize(0, 1);
  });

  test('a plain artifact does not', () => {
    const g = build([TRINKET.name]);
    g.act(0).cast(TRINKET.name, { pay: true });
    g.passAll();
    g.expect.handSize(0, 0);
  });
});
