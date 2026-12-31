// Morbid, "enters with two +1/+1 counters on it if a creature died this turn" (CR 700.4, 614.1c, 614.12, 122.1b): Cackling Slasher, Gravetiller Wurm, Blacksnag Buzzard, Festerhide Boar,
// Somberwald Spider. The condition is the one of `condition.creature-died-this-turn`, read as the permanent enters. SYNTHETIC cards with the real wordings, played through applyAction.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

const BOAR = parsed(
  'SYNTHETIC Morbid Boar',
  'Creature — Boar',
  'This creature enters with two +1/+1 counters on it if a creature died this turn.',
  { manaCost: '{2}{G}', colors: ['G'], power: '2', toughness: '2' },
);

describe('the card is valid', () => {
  test('the Boar passes the card validator', () => {
    expect(validateCard(BOAR)).toEqual([]);
  });
});

describe('what stays unread, whole', () => {
  test.each([
    'This creature enters with two +1/+1 counters on it if a creature card died this turn.',
    'This creature enters with two +1/+1 counters on it if a creature died last turn.',
    'This creature enters with two +1/+1 counters on it if a creature dies this turn.',
    'This creature enters with X +1/+1 counters on it if a creature died this turn.',
  ])('%s', (text) => {
    expect(dropped(text, 'creature'), text).toBeDefined();
  });
});

describe('in a game', () => {
  const cast = (killFirst: boolean) => {
    const g = scenario()
      .define(BOAR)
      .seat(0)
      .hand(BOAR.name, ...(killFirst ? ['Lightning Bolt'] : []))
      .battlefield('Mountain', { count: 1 })
      .battlefield('Forest', { count: 3 })
      .seat(1)
      .battlefield('Grizzly Bears', { label: 'bears' })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    if (killFirst) {
      g.act(0).cast('Lightning Bolt', { pay: true, targets: ['bears'] });
      g.passAll();
      g.expect.zone('Grizzly Bears', 'graveyard', { seat: 1 });
    }
    g.act(0).cast(BOAR.name, { pay: true });
    g.passAll();
    return g;
  };

  test('cast after a creature died, it enters with its counters', () => {
    const g = cast(true);
    g.expect.counters({ name: BOAR.name, zone: 'battlefield', seat: 0 }, { '+1/+1': 2 });
    g.expect.invariants();
  });

  test('cast when no creature died, it enters without any', () => {
    const g = cast(false);
    g.expect.counters({ name: BOAR.name, zone: 'battlefield', seat: 0 }, {});
    g.expect.invariants();
  });
});
