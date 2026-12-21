// CR 615.7 (Prevention Effects): "Prevent the next 1 damage that would be dealt to ~ this turn" (Rock Hydra, Opal-Eye and others).
// SYNTHETIC card carrying a real Oracle line. Played through applyAction.
import { scenario } from '@commander-arena/engine/testing';
import { describe, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const WALL = parsed(
  'SYNTHETIC Shielded Wall',
  'Creature — Wall',
  '{R}: Prevent the next 1 damage that would be dealt to ~ this turn.',
  { manaCost: '{2}', power: '0', toughness: '3' },
);
const FILLER = Array.from({ length: 12 }, () => 'Mountain');

function game() {
  return scenario({ seats: 2 })
    .define(WALL)
    .seat(0)
    .library(...FILLER)
    .hand('Lightning Bolt')
    .battlefield(WALL.name, 'Mountain', 'Mountain')
    .seat(1)
    .library(...FILLER)
    .at('precombatMain', { active: 0 })
    .build();
}

describe('prevent the next N damage that would be dealt to ~ (CR 615.7)', () => {
  test('the shield soaks one of the three damage, so the 0/3 survives a Lightning Bolt', () => {
    const g = game();
    g.act(0).activate(WALL.name, { pay: true });
    g.passAll();
    g.act(0).cast('Lightning Bolt', { pay: true, targets: [WALL.name] });
    g.passAll();
    g.expect.zone(WALL.name, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('without the shield the same Lightning Bolt kills it', () => {
    const g = game();
    g.act(0).cast('Lightning Bolt', { pay: true, targets: [WALL.name] });
    g.passAll();
    g.expect.zone(WALL.name, 'graveyard', { seat: 0 });
  });
});
