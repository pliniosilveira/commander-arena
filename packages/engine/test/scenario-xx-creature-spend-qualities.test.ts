// "Spend this mana only to cast creature spells with mana value 4 or greater or creature spells with {X} in their mana costs." (Helga, Skittish Seer, issue 1125):
// `spendOnly` with `types` creature and `qualities`: the spell is a creature AND has one of the qualities. Pins: CR 106.6 (mana spend restrictions), CR 202.3 (mana
// value), CR 107.3 ({X} in a cost). Cards are SYNTHETIC; the test names only the caster, so it holds with more seats.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type CardDefinition, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const ROCK = 'SYNTHETIC Creature Quality Rock';
const BIG_CREATURE = 'SYNTHETIC Big Creature'; // {3}{G}{G} 5/5
const SMALL_CREATURE = 'SYNTHETIC Small Creature'; // {G}{G} 2/2
const X_CREATURE = 'SYNTHETIC X Creature'; // {X}{G}{G} 2/2
const BIG_SORCERY = 'SYNTHETIC Big Noncreature Sorcery'; // {3}{G}{G}: gain 5

const rock: CardDefinition = singleFace({
  name: ROCK,
  manaCost: ['2'],
  types: ['artifact'],
  colors: [],
  colorIdentity: ['G'],
  oracleText:
    'SYNTHETIC: {T}: Add {G}{G}. Spend this mana only to cast creature spells with mana value 4 or greater or creature spells with {X} in their mana costs.',
  abilities: [
    {
      kind: 'mana',
      cost: [{ kind: 'tap' }],
      production: { kind: 'fixed', mana: ['G', 'G'] },
      spendOnly: {
        types: ['creature'],
        qualities: [{ kind: 'manaValueAtLeast', value: 4 }, { kind: 'hasX' }],
      },
    },
  ],
});
const creature = (name: string, manaCost: string[], power: number): CardDefinition =>
  singleFace({
    name,
    manaCost,
    types: ['creature'],
    subtypes: ['Beast'],
    colors: ['G'],
    colorIdentity: ['G'],
    power,
    toughness: power,
    oracleText: '',
    abilities: [],
  });
const bigCreature = creature(BIG_CREATURE, ['3', 'G', 'G'], 5);
const smallCreature = creature(SMALL_CREATURE, ['G', 'G'], 2);
const xCreature = creature(X_CREATURE, ['X', 'G', 'G'], 2);
const bigSorcery: CardDefinition = singleFace({
  name: BIG_SORCERY,
  manaCost: ['3', 'G', 'G'],
  types: ['sorcery'],
  colors: ['G'],
  colorIdentity: ['G'],
  oracleText: 'SYNTHETIC: you gain 5 life.',
  spell: { effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 5 } },
});

const LIB = Array.from({ length: 12 }, () => 'Plains');
const base = () =>
  scenario()
    .define(rock)
    .define(bigCreature)
    .define(smallCreature)
    .define(xCreature)
    .define(bigSorcery)
    .seat(0)
    .library(...LIB)
    .seat(1)
    .library(...LIB)
    .seat(0);

describe('creature spells with a quality (CR 106.6, 202.3, 107.3)', () => {
  test.each([rock, bigCreature, smallCreature, xCreature, bigSorcery])('$name is valid', (card) => {
    expect(validateCard(card)).toEqual([]);
  });

  test('a creature spell with mana value 5 can be paid with it', () => {
    const g = base()
      .hand(BIG_CREATURE)
      .battlefield(ROCK, 'Forest', 'Forest', 'Forest')
      .at('precombatMain')
      .build();
    g.act(0).cast(BIG_CREATURE, { pay: true });
    g.passAll();
    g.expect.zone(BIG_CREATURE, 'battlefield');
    g.expect.tapped(ROCK);
  });

  test('a noncreature spell with mana value 5 cannot use it', () => {
    const g = base()
      .hand(BIG_SORCERY)
      .battlefield(ROCK, 'Forest', 'Forest', 'Forest')
      .at('precombatMain')
      .build();
    g.expect.illegal(0, { cast: BIG_SORCERY });
  });

  test('a creature spell with mana value 2 cannot use it', () => {
    const g = base().hand(SMALL_CREATURE).battlefield(ROCK).at('precombatMain').build();
    g.expect.illegal(0, { cast: SMALL_CREATURE });
  });

  test('a creature spell with {X} in its cost can use it, whatever X is', () => {
    const g = base().hand(X_CREATURE).battlefield(ROCK).at('precombatMain').build();
    // The rock is the only source, so X can only be 0 and the engine does not ask for it.
    g.act(0).cast(X_CREATURE).payManual([ROCK]);
    g.passAll();
    g.expect.zone(X_CREATURE, 'battlefield');
  });
});
