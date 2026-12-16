// "Return all creatures to their owners' hands except for Krakens, Leviathans, Octopuses, and Serpents": a mass bounce whose selector excludes creature types
// (the engine's `notSubtypes` on an `each` selector), played in a three-seat game.
// Pins: CR 205.3m (a creature with any listed type is excluded), CR 108.3 (a card goes to its owner's hand), CR 400.7 (a returned card is a new object).
// Cards are SYNTHETIC (defined in this file).
import { describe, expect, test } from 'vitest';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const WAVE = 'SYNTHETIC Selective Tide';
const KRAKEN = 'SYNTHETIC Test Kraken';
const SERPENT = 'SYNTHETIC Test Serpent Elf';
const ELF = 'SYNTHETIC Test Elf';
const GOBLIN = 'SYNTHETIC Test Goblin';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const wave = singleFaceCard({
  name: WAVE,
  manaCost: ['U'],
  types: ['instant'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText:
    "Return all creatures to their owners' hands except for Krakens, Leviathans, Octopuses, and Serpents.",
  spell: {
    effect: {
      kind: 'moveToZone',
      objects: {
        kind: 'each',
        filter: { types: ['creature'], notSubtypes: ['Kraken', 'Leviathan', 'Octopus', 'Serpent'] },
      },
      to: 'hand',
    },
  },
});

const creature = (name: string, subtypes: readonly string[]) =>
  singleFaceCard({
    name,
    manaCost: ['1'],
    types: ['creature'],
    subtypes,
    colors: [],
    colorIdentity: [],
    power: 1,
    toughness: 1,
    oracleText: '',
  });

function game() {
  return scenario({ seats: 3 })
    .define(wave)
    .define(creature(KRAKEN, ['Kraken']))
    .define(creature(SERPENT, ['Serpent', 'Elf']))
    .define(creature(ELF, ['Elf']))
    .define(creature(GOBLIN, ['Goblin']))
    .seat(0)
    .life(20)
    .hand(WAVE)
    .battlefield('Island')
    .battlefield(KRAKEN, ELF)
    .library(...LIBRARY)
    .seat(1)
    .life(20)
    .battlefield(SERPENT, GOBLIN)
    .library(...LIBRARY)
    .seat(2)
    .life(20)
    .battlefield(ELF, GOBLIN)
    .library(...LIBRARY)
    .at('precombatMain')
    .build();
}

describe('return all creatures except for some creature types, with three players', () => {
  test("creatures of every player go to their owners' hands, except those with a listed type", () => {
    const g = game();
    g.act(0).cast(WAVE, { pay: true });
    g.passAll();
    g.expect.zone(KRAKEN, 'battlefield', { seat: 0 });
    g.expect.zone(ELF, 'hand', { seat: 0 });
    g.expect.zone(SERPENT, 'battlefield', { seat: 1 });
    g.expect.zone(GOBLIN, 'hand', { seat: 1 });
    g.expect.zone(ELF, 'hand', { seat: 2 });
    g.expect.zone(GOBLIN, 'hand', { seat: 2 });
    expect(g.state.seats).toHaveLength(3);
    g.expect.invariants();
  });
});
