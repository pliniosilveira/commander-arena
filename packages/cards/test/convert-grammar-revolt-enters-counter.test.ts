// Revolt, "enters with a +1/+1 counter on it if a permanent left the battlefield under your control this turn" (CR 207.2c, 400.7, 614.12, 122.1b): Narnam Renegade, Putrid Pals, Lifecraft
// Cavalry, Greenwheel Liberator, Night Market Aeronaut. The condition is the one of `condition.permanent-left-under-control`, read as the permanent enters.
// SYNTHETIC cards with the real wordings, played through applyAction.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

const PALS = parsed(
  'SYNTHETIC Revolt Pals',
  'Creature — Zombie',
  'This creature enters with a +1/+1 counter on it if a permanent left the battlefield under your control this turn.',
  { manaCost: '{2}{G}', colors: ['G'], power: '2', toughness: '2' },
);

describe('the card is valid', () => {
  test('the Pals pass the card validator', () => {
    expect(validateCard(PALS)).toEqual([]);
  });
});

describe('what stays unread, whole', () => {
  test.each([
    'This creature enters with a +1/+1 counter on it if a permanent left the battlefield this turn.',
    'This creature enters with a +1/+1 counter on it if a creature left the battlefield under your control this turn.',
    'This creature enters with a +1/+1 counter on it if a permanent left the battlefield under an opponent’s control this turn.',
    'This creature enters with X +1/+1 counters on it if a permanent left the battlefield under your control this turn.',
  ])('%s', (text) => {
    expect(dropped(text, 'creature'), text).toBeDefined();
  });
});

describe('in a game', () => {
  const cast = (revolt: boolean) => {
    const g = scenario()
      .define(PALS)
      .seat(0)
      .hand(PALS.name, ...(revolt ? ['Lightning Bolt'] : []))
      .battlefield('Mountain', { count: 1 })
      .battlefield('Forest', { count: 3 })
      .battlefield('Grizzly Bears', { label: 'mine' })
      .seat(1)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    if (revolt) {
      g.act(0).cast('Lightning Bolt', { pay: true, targets: ['mine'] });
      g.passAll();
      g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
    }
    g.act(0).cast(PALS.name, { pay: true });
    g.passAll();
    return g;
  };

  test('cast after a permanent of yours left the battlefield, it enters with its counter', () => {
    const g = cast(true);
    g.expect.counters({ name: PALS.name, zone: 'battlefield', seat: 0 }, { '+1/+1': 1 });
    g.expect.invariants();
  });

  test('cast when none left, it enters without one', () => {
    const g = cast(false);
    g.expect.counters({ name: PALS.name, zone: 'battlefield', seat: 0 }, {});
    g.expect.invariants();
  });
});
