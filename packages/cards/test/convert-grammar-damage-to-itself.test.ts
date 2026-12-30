// Family "Target creature deals damage to itself equal to its power." (Repentance, Justice Strike, Kiku's Shadow, Wrack with Madness, Inner Struggle). A SYNTHETIC instant carries the real
// wording. Pins CR 120.3 (the creature is the source and the recipient of damage equal to its power).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const SELF_HIT = parsed(
  'SYNTHETIC Self Hit',
  'Instant',
  'Target creature deals damage to itself equal to its power.',
  { manaCost: '{2}{W}', colors: ['W'] },
);
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

describe('target creature deals damage to itself equal to its power', () => {
  test('nearby wordings stay unread', () => {
    for (const text of [
      'Target creature deals damage to itself.',
      'Up to one target creature deals damage to itself equal to its power.',
    ]) {
      const card = syntheticCard({
        name: 'SYNTHETIC X',
        typeLine: 'Instant',
        manaCost: '{2}{W}',
        oracleText: text,
      });
      expect(parseOnly(card).support.status, text).not.toBe('supported');
    }
  });

  test('a 2/2 deals 2 damage to itself and dies', () => {
    const g = scenario()
      .define(SELF_HIT)
      .seat(0)
      .hand(SELF_HIT.name)
      .library(...LIBRARY)
      .battlefield('Plains', 'Plains', 'Plains')
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Grizzly Bears', { label: 'bear' })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(SELF_HIT.name, { targets: ['bear'], pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 1 });
  });
});
