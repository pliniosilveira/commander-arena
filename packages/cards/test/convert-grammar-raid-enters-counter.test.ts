// Raid, "enters with a +1/+1 counter on it if you attacked this turn" (CR 508.1, 614.1c, 614.12, 122.1b): Goblin Boarders, Swaggering Corsair, Rigging Runner, Storm Fleet Aerialist,
// War-Name Aspirant, Cruel Administrator. The condition is the one of `condition.attacked-with-creatures` and the counter is put on the permanent only if it held as it entered.
// SYNTHETIC cards with the real wordings, played through applyAction.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

const BOARDERS = parsed(
  'SYNTHETIC Parsed Boarders',
  'Creature — Goblin Pirate',
  'Raid — This creature enters with a +1/+1 counter on it if you attacked this turn.',
  { manaCost: '{2}{R}', colors: ['R'], power: '3', toughness: '1' },
);
const RUNNER = parsed(
  'SYNTHETIC Parsed Runner',
  'Creature — Goblin Pirate',
  'First strike\nRaid — This creature enters with a +1/+1 counter on it if you attacked this turn.',
  { manaCost: '{1}{R}', colors: ['R'], power: '2', toughness: '1' },
);

describe('the cards are valid', () => {
  test('the Boarders and the Runner pass the card validator', () => {
    for (const card of [BOARDERS, RUNNER]) expect(validateCard(card)).toEqual([]);
  });
});

describe('what stays unread, whole', () => {
  test.each([
    'Raid — This creature enters with X +1/+1 counters on it if you attacked this turn.',
    'Raid — This creature enters with a +1/+1 counter on it if you attacked this combat.',
    'This creature enters with a +1/+1 counter on it if an opponent attacked this turn.',
    'This creature enters with a +1/+1 counter if you attacked this turn.',
  ])('%s', (text) => {
    expect(dropped(text, 'creature'), text).toBeDefined();
  });
});

describe('in a game', () => {
  const cast = (attackFirst: boolean) => {
    const g = scenario()
      .define(BOARDERS)
      .seat(0)
      .hand(BOARDERS.name)
      .battlefield('Mountain', { count: 3 })
      .battlefield('Grizzly Bears', { label: 'bears' })
      .seat(1)
      .battlefield('Wall of Stone')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    if (attackFirst) g.playCombat({ attack: ['Grizzly Bears'], until: 'postcombatMain' });
    g.act(0).cast(BOARDERS.name, { pay: true });
    g.passAll();
    return g;
  };

  test('cast after a creature attacked, it enters with its counter', () => {
    const g = cast(true);
    g.expect.counters({ name: BOARDERS.name, zone: 'battlefield', seat: 0 }, { '+1/+1': 1 });
    g.expect.invariants();
  });

  test('cast before any attack, it enters without one', () => {
    const g = cast(false);
    g.expect.counters({ name: BOARDERS.name, zone: 'battlefield', seat: 0 }, {});
    g.expect.invariants();
  });
});
