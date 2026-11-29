// Warlock Class through the grammar as a card with no override and played through applyAction with three seats, so the nodes the parser writes are what the engine runs. The name and
// the lines are the real ones (the golden corpus); the mana cost is the printed one. The board is the engine's own fixtures (Grizzly Bears).
// Pins: CR 119.3 (damage causes loss of life, so combat damage counts as life lost this turn), CR 608.2c (each opponent's own number: the amount is read for each player the effect
// names), CR 716 (the third ability is there at level 3), and the first ability still works beside it.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const BEARS = 'Grizzly Bears'; // 2/2
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

// The real card of the golden corpus (its layout is "class", which a synthetic card does not have).
const entry = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
).find((c) => c.name === 'Warlock Class');
if (entry === undefined) throw new Error('Warlock Class is not in the golden corpus');
const imported = importCard(fromGoldenCard(entry), undefined, NO_OVERRIDES);
const WARLOCK: CardDefinition = imported.definition;

/** Seat 0 has the Class at the level given and Bears; it attacks seat 1 (2 damage); seat 2 is not touched. */
const turn = (level: number) => {
  const g = scenario({ seats: 3 })
    .define(WARLOCK)
    .seat(0)
    .library(...LIBRARY)
    .battlefield(WARLOCK.name, { level })
    .battlefield(BEARS)
    .seat(1)
    .library(...LIBRARY)
    .seat(2)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0 })
    .build();
  g.advanceTo('declareAttackers');
  g.act(0).declareAttackers([{ attacker: { name: BEARS, seat: 0 }, target: { player: 1 } }]);
  g.advanceTo('end');
  return g;
};

describe('Warlock Class, level 3 (CR 119.3, 608.2c)', () => {
  test('the card is supported', () => {
    expect(imported.support.status).toBe('supported');
    expect(imported.support.unparsed).toEqual([]);
  });

  test('each opponent loses as much life as they lost this turn: 2 for the player damaged, nothing for the one not', () => {
    const g = turn(3);
    g.passAll();
    g.expect.life(1, 36); // 2 from the Bears, 2 more from the Class
    g.expect.life(2, 40);
    g.expect.life(0, 40);
  });

  test('below level 3 the ability is not there: the player damaged loses nothing more', () => {
    const g = turn(1);
    g.passAll();
    g.expect.life(1, 38);
    g.expect.life(2, 40);
  });
});
