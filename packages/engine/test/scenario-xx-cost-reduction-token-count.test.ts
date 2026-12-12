// "Instant and sorcery spells you cast cost {1} less to cast for each creature token you control." (Magnus the Red): a `costReduction` of the spells of the controller, counted from the
// creature tokens they control as the cost is determined. Pins: CR 601.2f and 118.7a (the reduction takes generic mana only), CR 111.1 (a token is not a card: a nontoken creature
// counts nothing), CR 109.4 (tokens another player controls count nothing: "you control"). Cards are SYNTHETIC but for the real Grizzly Bears and Mountain.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type CardDefinition, getLegalActions, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

const REDUCER = 'SYNTHETIC Token Discounter';
const MAKER = 'SYNTHETIC Token Maker'; // {R} sorcery: two 1/1 creature tokens
const SPELL = 'SYNTHETIC Costly Instant'; // {4}{R} instant
const OTHER = 'SYNTHETIC Token Gifter'; // {R} sorcery: two 1/1 tokens for the opponent in seat 1
const BEARS = 'Grizzly Bears';

const WISP = {
  name: 'Wisp',
  manaCost: null,
  supertypes: [],
  types: ['creature'],
  subtypes: ['Spirit'],
  colors: [],
  power: 1,
  toughness: 1,
  loyalty: null,
  defense: null,
  oracleText: '',
  abilities: [],
} as const;

const reducer: CardDefinition = singleFace({
  name: REDUCER,
  manaCost: ['R'],
  types: ['creature'],
  subtypes: ['Demon'],
  colors: ['R'],
  colorIdentity: ['R'],
  power: 1,
  toughness: 1,
  oracleText:
    'SYNTHETIC: instant and sorcery spells you cast cost {1} less to cast for each creature token you control.',
  abilities: [
    {
      kind: 'static',
      static: {
        kind: 'costReduction',
        spells: { controller: 'you', anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }] },
        amount: {
          kind: 'countOf',
          filter: { types: ['creature'], token: true, controller: 'you' },
        },
      },
    },
  ],
});
const maker = (name: string, player: 'you' | 'opponent'): CardDefinition =>
  singleFace({
    name,
    manaCost: ['R'],
    types: ['sorcery'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText: 'SYNTHETIC: create two 1/1 creature tokens.',
    abilities: [],
    spell: {
      effect: {
        kind: 'createToken',
        count: 2,
        token: { kind: 'custom', definition: WISP },
        ...(player === 'you' ? {} : { controller: { kind: 'eachOpponent' } }),
      },
    },
  });
const costly: CardDefinition = singleFace({
  name: SPELL,
  manaCost: ['4', 'R'],
  types: ['instant'],
  colors: ['R'],
  colorIdentity: ['R'],
  oracleText: 'SYNTHETIC: you gain 1 life.',
  abilities: [],
  spell: { effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 } },
});

const build = (mountains: number): ScenarioGame =>
  scenario({ seats: 3 })
    .define(reducer)
    .define(maker(MAKER, 'you'))
    .define(maker(OTHER, 'opponent'))
    .define(costly)
    .seat(0)
    .battlefield(REDUCER, BEARS)
    .battlefield('Mountain', { count: mountains })
    .hand(MAKER, OTHER, SPELL)
    .library('Island', 'Island')
    .seat(1)
    .library('Island')
    .seat(2)
    .library('Island')
    .at('precombatMain', { active: 0 })
    .build();

const castable = (g: ScenarioGame, name: string): boolean => {
  const card = g.find({ name, zone: 'hand', seat: 0 })[0];
  return getLegalActions(g.state, 0).some(
    (a) => a.kind === 'castSpell' && a.object === card?.id && a.alternative === undefined,
  );
};

describe('the card is valid', () => {
  test('the SYNTHETIC cards pass validateCard', () => {
    for (const card of [reducer, maker(MAKER, 'you'), maker(OTHER, 'opponent'), costly])
      expect(validateCard(card)).toEqual([]);
  });
});

describe('instant and sorcery spells cost {1} less for each creature token you control (CR 601.2f)', () => {
  test('a nontoken creature counts nothing: {4}{R} needs five mana', () => {
    expect(castable(build(4), SPELL)).toBe(false);
    expect(castable(build(5), SPELL)).toBe(true);
  });

  test('two creature tokens take {2} off the generic part', () => {
    // {R} for the maker leaves the rest: {2}{R} for the spell after two tokens.
    const g = build(4);
    g.act(0).cast(MAKER, { pay: true });
    g.passAll();
    expect(castable(g, SPELL)).toBe(true);
    const short = build(3);
    short.act(0).cast(MAKER, { pay: true });
    short.passAll();
    expect(castable(short, SPELL)).toBe(false);
  });

  test('tokens another player controls count nothing', () => {
    const g = build(4);
    g.act(0).cast(OTHER, { pay: true });
    g.passAll();
    // Three Mountains are left: {4}{R} is still out of reach.
    expect(castable(g, SPELL)).toBe(false);
    expect(g.find({ name: 'Wisp', zone: 'battlefield', seat: 1 })).toHaveLength(2);
    expect(g.find({ name: 'Wisp', zone: 'battlefield', seat: 2 })).toHaveLength(2);
  });
});
