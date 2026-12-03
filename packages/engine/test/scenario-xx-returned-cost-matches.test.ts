// "{T}, Return a land you control to its owner's hand: Draw a card. Then discard a card unless that land had a nonbasic land type." (Wonderscape Sage): the condition
// `returnedAsCostMatches` reads the permanent the cost of the activated ability returned, and the filter field `nonbasicLandType` says "a land type that is not basic".
// Pins: CR 602.2b (the cost is paid as the ability is activated and the ability remembers it), CR 118.3, CR 205.3i (land types), CR 305.6 (basic land types), CR 113.7a (the
// permanent is read as it last was on the battlefield). The CR text was not available to check these rules. The cards are SYNTHETIC, defined in this file.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const SAGE = 'SYNTHETIC Return Sage';
const CAVE = 'SYNTHETIC Cave Land';
const BOG = 'SYNTHETIC Desert Bog Land';

const SAGE_CARD = singleFace({
  name: SAGE,
  manaCost: ['2', 'U'],
  types: ['creature'],
  subtypes: ['Human'],
  colors: ['U'],
  colorIdentity: ['U'],
  power: 1,
  toughness: 1,
  oracleText:
    "{T}, Return a land you control to its owner's hand: Draw a card. Then discard a card unless that land had a nonbasic land type.",
  abilities: [
    {
      kind: 'activated',
      cost: [
        { kind: 'tap' },
        { kind: 'returnToHand', what: { types: ['land'], controller: 'you' } },
      ],
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'draw', player: { kind: 'you' }, count: 1 },
          {
            kind: 'conditional',
            condition: {
              kind: 'not',
              term: {
                kind: 'returnedAsCostMatches',
                filter: { types: ['land'], nonbasicLandType: true },
              },
            },
            effect: { kind: 'discard', player: { kind: 'you' }, count: 1 },
          },
        ],
      },
    },
  ],
});

const land = (name: string, subtypes: string[]) =>
  singleFace({
    name,
    manaCost: null,
    types: ['land'],
    subtypes,
    colors: [],
    colorIdentity: [],
    oracleText: '',
    abilities: [],
  });

function start(...lands: string[]) {
  const b = scenario()
    .define(SAGE_CARD)
    .define(land(CAVE, ['Cave']))
    .define(land(BOG, ['Desert', 'Swamp']))
    .seat(0)
    .battlefield(SAGE)
    .hand('Grizzly Bears')
    .library('Island', { count: 4 });
  for (const l of lands) b.battlefield(l);
  return b.seat(1).library('Island', { count: 4 }).build();
}

describe('the condition reads the land the cost returned', () => {
  test('the card is valid', () => {
    expect(validateCard(SAGE_CARD)).toEqual([]);
  });

  test('a basic land: a card must be discarded', () => {
    const g = start('Forest');
    g.act(0).activate(SAGE);
    g.passAll();
    g.expect.pending('chooseCards', 0);
  });

  test('a land with a nonbasic land type (Cave): nothing is discarded', () => {
    const g = start(CAVE);
    g.act(0).activate(SAGE);
    g.passAll();
    g.expect.pending('priority', 0);
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
  });

  test('a land with a basic and a nonbasic land type counts: nothing is discarded', () => {
    const g = start(BOG);
    g.act(0).activate(SAGE);
    g.passAll();
    g.expect.pending('priority', 0);
  });
});

describe('the validator', () => {
  test('the condition is read only by an activated ability whose cost returns a permanent', () => {
    const spell = singleFace({
      name: 'SYNTHETIC Wrong Place',
      manaCost: ['1'],
      types: ['instant'],
      subtypes: [],
      colors: [],
      colorIdentity: [],
      oracleText: '',
      abilities: [],
      spell: {
        effect: {
          kind: 'conditional',
          condition: { kind: 'returnedAsCostMatches', filter: { types: ['land'] } },
          effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
        },
      },
    });
    expect(validateCard(spell).length).toBeGreaterThan(0);
  });

  test('the filter describes the permanent: no controller', () => {
    const card = singleFace({
      name: 'SYNTHETIC Wrong Filter',
      manaCost: ['1'],
      types: ['creature'],
      subtypes: [],
      colors: [],
      colorIdentity: [],
      power: 1,
      toughness: 1,
      oracleText: '',
      abilities: [
        {
          kind: 'activated',
          cost: [{ kind: 'tap' }, { kind: 'returnToHand', what: { types: ['land'] } }],
          effect: {
            kind: 'conditional',
            condition: {
              kind: 'returnedAsCostMatches',
              filter: { types: ['land'], controller: 'you' },
            },
            effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
          },
        },
      ],
    });
    expect(validateCard(card).length).toBeGreaterThan(0);
  });
});
