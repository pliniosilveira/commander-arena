// 20 Ways to Win deck (issue 140), group 9a: "No more than one creature can attack ~ each combat" (The Eternal Wanderer), a per-defender form of the attack limit.
// Pins: CR 508.1c (a restriction on the declaration), CR 604.1; the limit counts only the creatures attacking that permanent, not those attacking a player or another permanent.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const WALKER = parsed(
  'SYNTHETIC Limited Walker',
  'Legendary Planeswalker — Test',
  'No more than one creature can attack ~ each combat.',
  { manaCost: '{4}', loyalty: '4' },
);
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 8 }, () => 'Plains');

describe('an attack limit against one permanent', () => {
  const build = () =>
    scenario({ seats: 3 })
      .define(WALKER)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'a' })
      .battlefield(BEARS, { label: 'b' })
      .battlefield(BEARS, { label: 'c' })
      .seat(1)
      .library(...LIBRARY)
      .battlefield(WALKER.name, { label: 'walker' })
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('two attackers on the planeswalker are refused, one on it and others elsewhere accepted', () => {
    const g = build();
    g.advanceTo('declareAttackers', { attack: false });
    expect(
      g.act(0).try.declareAttackers([
        { attacker: 'a', target: 'walker' },
        { attacker: 'b', target: 'walker' },
      ]).ok,
    ).toBe(false);
    expect(
      g.act(0).try.declareAttackers([
        { attacker: 'a', target: 'walker' },
        { attacker: 'b', target: { player: 1 } },
        { attacker: 'c', target: { player: 2 } },
      ]).ok,
    ).toBe(true);
  });

  test('the legal declarations never send two creatures at the planeswalker', () => {
    const g = build();
    g.advanceTo('declareAttackers', { attack: false });
    const lists = g.legalActions(0).flatMap((a) => (a.kind === 'declareAttackers' ? [a] : []));
    expect(lists.length).toBeGreaterThan(0);
    for (const a of lists) {
      const atWalker = a.attacks.filter((x) => x.target.kind === 'permanent').length;
      expect(atWalker).toBeLessThanOrEqual(1);
    }
  });
});
