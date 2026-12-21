// "You get an emblem with \"You have no maximum hand size.\"" (Mordenkainen's −10): the static ability of an emblem works from the command zone (CR 114.4), so its owner keeps every card
// as the cleanup step begins (CR 402.2, 514.1); the other players still have seven.
// Cards: a SYNTHETIC sorcery of this file and the real basic lands.
import { describe, expect, test } from 'vitest';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const SPELL = 'SYNTHETIC Endless Thoughts';

const spell = singleFaceCard({
  name: SPELL,
  manaCost: ['U'],
  types: ['sorcery'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText: 'You get an emblem with "You have no maximum hand size."',
  spell: {
    effect: {
      kind: 'createEmblem',
      abilities: [{ kind: 'static', static: { kind: 'noMaximumHandSize' } }],
      text: 'You have no maximum hand size.',
    },
  },
});

const NINE = [
  'Forest',
  'Plains',
  'Swamp',
  'Mountain',
  'Forest',
  'Plains',
  'Swamp',
  'Mountain',
  'Forest',
];

describe('an emblem with no maximum hand size', () => {
  test('its owner keeps nine cards through the cleanup step (three seats)', () => {
    const g = scenario({ seats: 3 })
      .define(spell)
      .seat(0)
      .hand(SPELL, ...NINE)
      .battlefield('Island')
      .library('Plains', 'Plains')
      .seat(1)
      .library('Plains', 'Plains')
      .seat(2)
      .library('Plains', 'Plains')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(SPELL, { pay: true });
    g.passAll();
    g.advanceTo('upkeep', { turn: 'next' });
    expect(g.state.seats[0]?.hand).toHaveLength(9);
    g.expect.invariants();
  });

  test('another player’s emblem does not lift their own maximum', () => {
    const g = scenario({ seats: 3 })
      .define(spell)
      .seat(0)
      .hand(SPELL)
      .battlefield('Island')
      .library('Plains', 'Plains')
      .seat(1)
      .hand(...NINE)
      .library('Plains', 'Plains')
      .seat(2)
      .library('Plains', 'Plains')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(SPELL, { pay: true });
    g.passAll();
    g.advanceTo('upkeep', { turn: 'next' });
    // Seat 1's own cleanup step asks the discard down to seven.
    expect(() => g.advanceTo('upkeep', { turn: 'next' })).toThrow(/discard decision for seat 1/);
  });
});
