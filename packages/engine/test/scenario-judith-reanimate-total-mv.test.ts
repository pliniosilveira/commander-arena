// Command the Dreadhorde (issue 948): "Choose any number of target creature and/or planeswalker cards in graveyards. ~ deals damage to you equal to the total mana value of those cards. Put them
// onto the battlefield under your control." (CR 115.1, 202.3, 608.2b-c, 110.2a). The amount is `aggregate` with `targets`: the total mana value of the targets of one slot that are still legal.
// Cards: the SYNTHETIC Dread Command of this file and the real Grizzly Bears (mana value 2), Llanowar Elves (1), Giant Spider (4), Lightning Bolt and Swamp.
import { describe, expect, test } from 'vitest';
import type { SpellText } from '../src/ast/types';
import { validateCardStructure } from '../src/ast/validate';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const COMMAND = 'SYNTHETIC Dread Command';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const spell: SpellText = {
  targets: [
    {
      id: 't1',
      anyNumber: true,
      what: {
        kind: 'object',
        filter: {
          zone: 'graveyard',
          anyOf: [{ types: ['creature'] }, { types: ['planeswalker'] }],
        },
      },
    },
  ],
  effect: {
    kind: 'sequence',
    effects: [
      {
        kind: 'dealDamage',
        amount: { kind: 'aggregate', how: 'total', stat: 'manaValue', filter: {}, targets: 't1' },
        to: { kind: 'you' },
      },
      {
        kind: 'moveToZone',
        objects: { kind: 'target', id: 't1' },
        to: 'battlefield',
        controller: 'you',
      },
    ],
  },
} as SpellText;

const command = singleFaceCard({
  name: COMMAND,
  manaCost: ['B'],
  types: ['sorcery'],
  colors: ['B'],
  colorIdentity: ['B'],
  oracleText: 'Test.',
  spell,
});

const board = () =>
  scenario()
    .define(command)
    .seat(0)
    .library(...LIBRARY)
    .hand(COMMAND)
    .graveyard('Grizzly Bears')
    .battlefield('Swamp')
    .seat(1)
    .library(...LIBRARY)
    .graveyard('Giant Spider', 'Llanowar Elves', 'Lightning Bolt')
    .at('precombatMain', { active: 0 })
    .build();

describe('the damage is the total mana value of the chosen cards, read before they move (CR 202.3, 608.2c)', () => {
  test('cards of two graveyards: you take their total and control them all', () => {
    const g = board();
    g.act(0)
      .cast(COMMAND)
      .targets([
        { name: 'Grizzly Bears', zone: 'graveyard' },
        { name: 'Giant Spider', zone: 'graveyard' },
        { name: 'Llanowar Elves', zone: 'graveyard' },
      ])
      .pay();
    g.passAll();
    g.expect.life(0, 40 - 7);
    for (const name of ['Grizzly Bears', 'Giant Spider', 'Llanowar Elves']) {
      g.expect.zone(name, 'battlefield', { seat: 0 });
    }
    g.expect.zone('Lightning Bolt', 'graveyard', { seat: 1 });
    g.expect.invariants();
  });

  test('no target: no damage and nothing moves', () => {
    const g = board();
    g.act(0).cast(COMMAND).targets([]).pay();
    g.passAll();
    g.expect.life(0, 40);
    g.expect.zone('Giant Spider', 'graveyard', { seat: 1 });
  });

  test('the structure check refuses a slot that does not exist', () => {
    expect(validateCardStructure(command).map((i) => i.message)).toEqual([]);
    const bad = singleFaceCard({
      name: 'SYNTHETIC Dread Command Bad',
      manaCost: ['B'],
      types: ['sorcery'],
      colors: ['B'],
      colorIdentity: ['B'],
      oracleText: 'Test.',
      spell: {
        effect: {
          kind: 'dealDamage',
          amount: {
            kind: 'aggregate',
            how: 'total',
            stat: 'manaValue',
            filter: {},
            targets: 'nope',
          },
          to: { kind: 'you' },
        },
      } as SpellText,
    });
    expect(validateCardStructure(bad).length).toBeGreaterThan(0);
  });
});
