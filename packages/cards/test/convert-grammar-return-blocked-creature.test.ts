// Family "Whenever ~ blocks a creature, return that creature to its owner's hand at end of combat." (Wall of Tears, Aether Membrane, Kaijin of the Vanishing Touch). A SYNTHETIC creature
// carries the real wording. Pins CR 603.7c (a delayed trigger about the creature as it is now), CR 400.7 and CR 511.1.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const WALL = parsed(
  'SYNTHETIC Wall',
  'Creature — Wall',
  "Defender\nWhenever ~ blocks a creature, return that creature to its owner's hand at end of combat.",
  { manaCost: '{1}{U}', colors: ['U'], power: '0', toughness: '4' },
);
const LIBRARY = Array.from({ length: 12 }, () => 'Island');

describe("return that creature to its owner's hand at end of combat", () => {
  test('nearby wordings stay unread', () => {
    for (const text of [
      "Defender\nWhenever ~ blocks a creature, return that creature to its owner's hand.",
      "Defender\nWhenever ~ blocks a creature, return that creature to its owner's hand at end of turn.",
    ]) {
      const card = syntheticCard({
        name: 'SYNTHETIC X',
        typeLine: 'Creature — Wall',
        manaCost: '{1}{U}',
        oracleText: text,
        power: '0',
        toughness: '4',
      });
      expect(parseOnly(card).support.status, text).not.toBe('supported');
    }
  });

  test('the creature it blocked goes back to its owner’s hand once combat ends', () => {
    const g = scenario()
      .define(WALL)
      .seat(0)
      .library(...LIBRARY)
      .battlefield('Grizzly Bears', { label: 'bear' })
      .seat(1)
      .library(...LIBRARY)
      .battlefield(WALL.name, { label: 'wall' })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'bear', target: { player: 1 } }]);
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([{ blocker: 'wall', attacker: 'bear' }]);
    g.advanceTo('endOfCombat');
    g.passAll();
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
    g.expect.zone(WALL.name, 'battlefield', { seat: 1 });
  });
});
