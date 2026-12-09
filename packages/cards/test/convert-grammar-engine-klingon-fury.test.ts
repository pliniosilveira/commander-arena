// Klingon Fury deck (issue 77): the engine plays what the grammar reads. The texts are the real wording under SYNTHETIC names.
// Pins: CR 611.3a (continuous effects from a static ability), CR 613.4c, CR 702.11 (Hexproof), CR 302.6.
import { scenario } from '@commander-arena/engine/testing';
import { describe, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const FILLER = ['Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest'] as const;

describe('K\'Vort-Class Raider: "During your turn, ~ and creatures you control have hexproof."', () => {
  const RAIDER = parsed(
    'SYNTHETIC Raid Ship',
    'Artifact Creature — Spacecraft',
    'During your turn, ~ and creatures you control have hexproof.',
    { manaCost: '{1}{R}', power: '2', toughness: '2', colors: ['R'] },
  );
  const build = (active: 0 | 1) =>
    scenario()
      .define(RAIDER)
      .seat(0)
      .battlefield(RAIDER.name, 'Grizzly Bears')
      .library(...FILLER)
      .seat(1)
      .battlefield('Llanowar Elves')
      .library(...FILLER)
      .at('precombatMain', { active })
      .build();

  test("the source and the creatures its controller controls have hexproof on that player's turn only", () => {
    const mine = build(0);
    mine.expect.derived(RAIDER.name, { keywords: ['hexproof'] });
    mine.expect.derived('Grizzly Bears', { keywords: ['hexproof'] });
    mine.expect.derived('Llanowar Elves', { keywords: [] });
    const theirs = build(1);
    theirs.expect.derived(RAIDER.name, { keywords: [] });
    theirs.expect.derived('Grizzly Bears', { keywords: [] });
  });
});
