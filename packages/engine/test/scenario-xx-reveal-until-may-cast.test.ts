// "Reveal cards from the top of your library until you reveal a nonlegendary, nonland card with mana value 3 or less. You may cast that card without paying its mana cost. Put the rest on the
// bottom of your library in a random order." (the From Cute to Brute deck, group C: the `revealUntil` effect with `put: 'none'`, then `castFree` of the card found).
// Pins: CR 701.20 (reveal: the cards stay in the library), CR 608.2g and 118.9 (cast during resolution, free), CR 205.4 (nonlegendary), CR 202.3 (mana value), CR 401.4 (the rest go to the bottom).
// Cards: the SYNTHETIC creatures of this file, the real Plains.
import { describe, expect, test } from 'vitest';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';
import { libraryNames } from './scry-helpers';

const HOST = 'SYNTHETIC Chaos Seeker';
const SMALL = 'SYNTHETIC Small Bear';
const BIG = 'SYNTHETIC Big Bear';
const LEGEND = 'SYNTHETIC Legendary Cub';

const creature = (name: string, cost: string[], supertypes: string[] = []) =>
  singleFaceCard({
    name,
    manaCost: cost,
    supertypes: supertypes as never,
    types: ['creature'],
    subtypes: ['Bear'],
    colors: ['G'],
    colorIdentity: ['G'],
    power: 1,
    toughness: 1,
    oracleText: '',
    abilities: [],
  });

const host = singleFaceCard({
  name: HOST,
  manaCost: ['2', 'R'],
  types: ['creature'],
  subtypes: ['Human'],
  colors: ['R'],
  colorIdentity: ['R'],
  power: 2,
  toughness: 2,
  oracleText: 'Whenever ~ attacks, ...',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'attacks', what: { kind: 'this' } },
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'revealUntil',
            filter: {
              notTypes: ['land'],
              notSupertypes: ['legendary'],
              manaValue: { cmp: 'atMost', value: 3 },
            },
            put: 'none',
          },
          { kind: 'castFree', objects: { kind: 'moved' } },
        ],
      },
    },
  ],
});

const attack = (top: readonly string[]) => {
  const g = scenario()
    .seat(0)
    .define(host)
    .define(creature(SMALL, ['1', 'G']))
    .define(creature(BIG, ['4', 'G']))
    .define(creature(LEGEND, ['G'], ['legendary']))
    .library(...top, 'Plains', 'Plains')
    .battlefield(HOST)
    .seat(1)
    .library('Plains', 'Plains')
    .at('precombatMain')
    .build();
  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).declareAttackers([{ attacker: HOST, target: { player: 1 } }]);
  g.passAll();
  return g;
};

describe('reveal until a nonlegendary, nonland card with mana value 3 or less, then may cast it', () => {
  test('a legendary card and a card with a greater mana value are revealed past; the card found may be cast free', () => {
    const g = attack(['Plains', LEGEND, BIG, SMALL]);
    g.act(0).chooseCards({ name: SMALL, zone: 'library', seat: 0 });
    const spell = g.state.objects[g.state.stack[0] as `o${number}`];
    expect(spell?.stack?.manaSpent).toBeUndefined();
    g.passAll();
    g.expect.zone(SMALL, 'battlefield', { seat: 0 });
    // The cards revealed before it went on the bottom of the library.
    const library = libraryNames(g);
    expect(library.slice(-3).sort()).toEqual([BIG, LEGEND, 'Plains'].sort());
    g.expect.invariants();
  });

  test('declining leaves the card found in the library and still puts the rest on the bottom', () => {
    const g = attack(['Plains', SMALL]);
    g.act(0).chooseCards();
    g.expect.zone(SMALL, 'library', { seat: 0 });
    const library = libraryNames(g);
    expect(library[0]).toBe(SMALL);
    expect(library.at(-3)).toBe('Plains');
  });

  test('with no card that fits the whole library is revealed and nothing is cast', () => {
    const g = attack([LEGEND, BIG]);
    expect(g.state.pending?.kind).not.toBe('chooseCards');
    g.expect.invariants();
  });
});
