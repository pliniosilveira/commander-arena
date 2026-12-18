// SYNTHETIC enchantment carrying real Oracle lines (Entity Tracker, Ghostly Dancers, Balemurk Leech): "Whenever an enchantment you control enters and whenever you fully unlock a Room, <effect>."
// Pins CR 603.2c (one ability that two events cause is one ability for each event, sharing the effect), 603.6a (an enters event), 709.5i (fully unlock a Room).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const TRACKER = parsed(
  'Synthetic Entity Tracker',
  'Creature — Test',
  'Whenever an enchantment you control enters and whenever you fully unlock a Room, draw a card.',
  { manaCost: '{2}{U}', power: '2', toughness: '2' },
);
const AURA = parsed('Synthetic Quiet Boon', 'Enchantment', '', { manaCost: '{1}' });
const FILLER = Array.from({ length: 12 }, () => 'Plains');

describe('"Whenever an enchantment you control enters and whenever you fully unlock a Room, draw a card."', () => {
  test('one ability for each event, sharing the effect', () => {
    const triggers = (TRACKER.faces[0]?.abilities ?? []).flatMap((a) =>
      a.kind === 'triggered' ? [a] : [],
    );
    expect(triggers.map((t) => t.trigger.kind).sort()).toEqual([
      'entersBattlefield',
      'roomFullyUnlocked',
    ]);
    expect(new Set(triggers.map((t) => JSON.stringify(t.effect))).size).toBe(1);
  });

  test('an enchantment of yours entering draws a card', () => {
    const g = scenario({ seats: 2 })
      .define(TRACKER)
      .define(AURA)
      .seat(0)
      .hand(AURA.name)
      .library(...FILLER)
      .battlefield(TRACKER.name, 'Island')
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(AURA.name, { pay: true });
    g.passAll();
    g.expect.zone(AURA.name, 'battlefield', { seat: 0 });
    g.expect.handSize(0, 1);
    g.expect.invariants();
  });

  test("an opponent's enchantment entering draws nothing", () => {
    const g = scenario({ seats: 2 })
      .define(TRACKER)
      .define(AURA)
      .seat(0)
      .library(...FILLER)
      .battlefield(TRACKER.name)
      .seat(1)
      .hand(AURA.name)
      .library(...FILLER)
      .battlefield('Island')
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).cast(AURA.name, { pay: true });
    g.passAll();
    g.expect.handSize(0, 0);
  });
});
