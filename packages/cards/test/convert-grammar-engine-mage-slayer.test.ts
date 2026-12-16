// Mage Slayer, run through the engine as written: a SYNTHETIC card with the wording of the real one.
// "Whenever equipped creature attacks, it deals damage equal to its power to the player or planeswalker it's attacking."
// Pins: CR 603.2 (the trigger), CR 508.1b (what an attacking creature attacks), CR 120.3 (the equipped creature is the source of the damage).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const LIBRARY = Array.from({ length: 20 }, () => 'Forest');

const slayer = parsed(
  'SYNTHETIC Parsed Slayer',
  'Artifact — Equipment',
  "Whenever equipped creature attacks, it deals damage equal to its power to the player or planeswalker it's attacking.\nEquip {3}",
  { manaCost: '{3}' },
);
const ogre = parsed('SYNTHETIC Parsed Ogre 3/3', 'Creature — Ogre', '', {
  manaCost: '{2}{R}',
  power: '3',
  toughness: '3',
  colors: ['R'],
});

describe('the lowering', () => {
  test('the equipped creature deals the damage to what it attacks', () => {
    expect(slayer.faces[0]?.abilities[0]).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'attacks', what: { kind: 'attached' } },
      effect: {
        kind: 'dealDamage',
        amount: { kind: 'powerOf', of: { kind: 'triggerSubject' } },
        from: { kind: 'triggerSubject' },
        to: { kind: 'attackedBy', of: { kind: 'triggerSubject' } },
      },
    });
  });
});

function table(attackerAt: 1 | 2) {
  const g = scenario({ seats: 3 })
    .define(slayer)
    .define(ogre)
    .seat(0)
    .library(...LIBRARY)
    .battlefield(ogre.name, { label: 'ogre' })
    .battlefield(slayer.name, { attachedTo: 'ogre' })
    .seat(1)
    .library(...LIBRARY)
    .seat(2)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0 })
    .build();
  g.advanceTo('declareAttackers');
  g.act(0).declareAttackers([{ attacker: 'ogre', target: { player: attackerAt } }]);
  return g;
}

describe('playing it with 3 seats', () => {
  test('attacking the first opponent: only that player takes the damage from the trigger', () => {
    const g = table(1);
    g.passAll();
    g.expect.life(1, 37);
    g.expect.life(2, 40);
  });

  test('attacking the second opponent: the damage goes to that player, not the first one', () => {
    const g = table(2);
    g.passAll();
    g.expect.life(2, 37);
    g.expect.life(1, 40);
  });
});
