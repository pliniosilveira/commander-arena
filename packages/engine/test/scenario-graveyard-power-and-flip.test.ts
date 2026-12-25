// "When ~ enters, return to your hand the creature card in your graveyard with the greatest power. If two or more cards are tied for greatest power, you choose one of them."
// and "{1}{B}: Exile target card from an opponent's graveyard. If no cards are in that graveyard, flip this creature."
// Pins: CR 608.2d (the card is chosen as the ability resolves, not targeted), CR 208.1 (power), CR 404.1 (only the controller's graveyard), CR 710.4 (flipping), CR 608.2c (the "if" is
// read after the exile), CR 608.2b (an ability whose only target is gone does nothing). Cards: all SYNTHETIC, defined here.
import { describe, expect, test } from 'vitest';
import { type Ability, type CardDefinition, type CardFace, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const creature = (name: string, power: number) =>
  singleFaceCard({
    name,
    manaCost: ['B'],
    types: ['creature'],
    subtypes: ['Rat'],
    colors: ['B'],
    colorIdentity: ['B'],
    power,
    toughness: 1,
    oracleText: '',
    abilities: [],
  });

const SMALL = creature('SYNTHETIC Small Rat', 1);
const BIG = creature('SYNTHETIC Big Rat', 4);
const OTHER_BIG = creature('SYNTHETIC Other Big Rat', 4);

const HAG_ABILITY: Ability = {
  kind: 'triggered',
  trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
  effect: {
    kind: 'moveToZone',
    objects: {
      kind: 'choose',
      filter: { zone: 'graveyard', controller: 'you', types: ['creature'] },
      greatest: 'power',
    },
    to: 'hand',
  },
};

const HAG = singleFaceCard({
  name: 'SYNTHETIC Power Hag',
  manaCost: ['B'],
  types: ['creature'],
  subtypes: ['Hag'],
  colors: ['B'],
  colorIdentity: ['B'],
  power: 2,
  toughness: 2,
  oracleText: 'SYNTHETIC',
  abilities: [HAG_ABILITY],
});

describe('return the creature card in your graveyard with the greatest power', () => {
  const board = (graveyard: readonly CardDefinition[]): ScenarioGame => {
    let b = scenario({ seats: 3 })
      .seat(0)
      .define(HAG)
      .define(SMALL)
      .define(BIG)
      .define(OTHER_BIG)
      .hand(HAG.name)
      .battlefield('Swamp')
      .graveyard(...graveyard.map((c) => c.name));
    b = b.seat(1).define(BIG).graveyard(BIG.name);
    b = b.seat(2).library('Swamp');
    return b.at('precombatMain').build();
  };

  test('the single greatest one comes back without a question, and nothing of another graveyard', () => {
    const g = board([SMALL, BIG]);
    g.act(0).cast(HAG.name, { pay: true });
    g.passAll();
    g.expect.zone(BIG.name, 'hand', { seat: 0 });
    g.expect.zone(SMALL.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('a tie asks the controller, who may take either one but not a smaller card', () => {
    const g = board([SMALL, BIG, OTHER_BIG]);
    g.act(0).cast(HAG.name, { pay: true });
    g.passAll();
    expect(() => g.act(0).chooseCards(SMALL.name)).toThrow();
    g.act(0).chooseCards(OTHER_BIG.name);
    g.expect.zone(OTHER_BIG.name, 'hand', { seat: 0 });
    g.expect.zone(BIG.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('with no creature card nothing happens', () => {
    const g = board([]);
    g.act(0).cast(HAG.name, { pay: true });
    g.passAll();
    g.expect.zone(HAG.name, 'battlefield');
    g.expect.invariants();
  });
});

const face = (input: Partial<CardFace> & Pick<CardFace, 'name' | 'types'>): CardFace => ({
  manaCost: null,
  supertypes: [],
  subtypes: [],
  colors: [],
  power: null,
  toughness: null,
  loyalty: null,
  defense: null,
  oracleText: '',
  abilities: [],
  spell: null,
  ...input,
});

const EXILE_AND_FLIP: Ability = {
  kind: 'activated',
  cost: [{ kind: 'mana', symbols: ['B'] }],
  targets: [
    {
      id: 't1',
      what: {
        kind: 'object',
        filter: { zone: 'graveyard', controller: 'opponent' },
      },
    },
  ],
  effect: {
    kind: 'sequence',
    effects: [
      { kind: 'exile', objects: { kind: 'target', id: 't1' } },
      {
        kind: 'conditional',
        condition: {
          kind: 'amountIs',
          amount: {
            kind: 'countOf',
            filter: {
              zone: 'graveyard',
              owner: { kind: 'ownerOf', of: { kind: 'target', id: 't1' } },
            },
          },
          compare: { cmp: 'atMost', value: 0 },
        },
        effect: { kind: 'flip', objects: { kind: 'this' } },
      },
    ],
  },
};

const ROBBER: CardDefinition = {
  oracleId: null,
  name: 'SYNTHETIC Grave Rat // SYNTHETIC Rat Lord',
  layout: 'flip',
  colorIdentity: ['B'],
  support: 'supported',
  faces: [
    face({
      name: 'SYNTHETIC Grave Rat',
      manaCost: ['B'],
      types: ['creature'],
      colors: ['B'],
      power: 2,
      toughness: 1,
      abilities: [EXILE_AND_FLIP],
    }),
    face({ name: 'SYNTHETIC Rat Lord', types: ['creature'], power: 4, toughness: 2 }),
  ],
};

describe('exile a card from an opponent’s graveyard; if no cards are in that graveyard, flip', () => {
  const board = (first: number, second: number): ScenarioGame => {
    let b = scenario({ seats: 3 })
      .seat(0)
      .define(ROBBER)
      .battlefield(ROBBER.name, 'Swamp', 'Swamp')
      .graveyard('Swamp');
    b = b.seat(1).graveyard(...Array<string>(first).fill('Island'));
    b = b.seat(2).graveyard(...Array<string>(second).fill('Forest'));
    return b.at('precombatMain').build();
  };
  const activate = (g: ScenarioGame, target: string) => {
    g.act(0).activate(ROBBER.name, { targets: [target], pay: true });
    g.passAll();
  };
  const flipped = (g: ScenarioGame) =>
    Object.values(g.state.objects).some((o) => o.zone === 'battlefield' && o.flipped === true);

  test('the card is valid', () => {
    expect(validateCard(ROBBER)).toEqual([]);
  });

  test('taking the last card of that graveyard flips it, whatever the other graveyards hold', () => {
    const g = board(1, 2);
    activate(g, 'Island');
    expect(flipped(g)).toBe(true);
    g.expect.invariants();
  });

  test('cards left in that graveyard keep it unflipped, though another graveyard is empty', () => {
    const g = board(2, 0);
    activate(g, 'Island[0]');
    expect(flipped(g)).toBe(false);
    g.expect.invariants();
  });
});

// "At the beginning of each player's upkeep, that player mills X cards, where X is the number of cards in their hand." (CR 603.2, 402.1, 701.17a)
describe('each player mills as many cards as they hold, on their own upkeep', () => {
  const MUSE = singleFaceCard({
    name: 'SYNTHETIC Dream Muse',
    manaCost: ['U'],
    types: ['creature'],
    subtypes: ['Spirit'],
    colors: ['U'],
    colorIdentity: ['U'],
    power: 2,
    toughness: 2,
    oracleText: 'SYNTHETIC',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'upkeep', whose: 'each' },
        effect: {
          kind: 'mill',
          player: { kind: 'triggerPlayer' },
          count: {
            kind: 'countOf',
            filter: { zone: 'hand', owner: { kind: 'triggerPlayer' } },
          },
        },
      },
    ],
  });

  test('with three seats only the player whose upkeep it is mills, their own hand size', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .define(MUSE)
      .battlefield(MUSE.name)
      .hand('Island', 'Island', 'Island')
      .library('Island', 'Island', 'Island')
      .seat(1)
      .hand('Island', 'Island')
      .library('Island', 'Island', 'Island', 'Island', 'Island')
      .seat(2)
      .hand('Island')
      .library('Island', 'Island', 'Island')
      .at('end', { active: 0, turn: 1 })
      .build();
    g.advanceTo('upkeep', { turn: 2 });
    g.passAll();
    const graveyard = (seat: number) => g.state.seats[seat]?.graveyard.length;
    expect([graveyard(0), graveyard(1), graveyard(2)]).toEqual([0, 2, 0]);
    g.expect.invariants();
  });
});
