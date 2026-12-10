// Mr. House, President and CEO (Hail, Caesar Fallout deck): the REAL Oracle text of the golden corpus goes through the grammar as a card with no override, reads as supported, and is played
// through the engine at a table of three. Pins: CR 706.1 and 706.2 (the dice are rolled together; each shows a result), CR 602.2b and 601.2h (the mana spent to activate the ability, and which
// source made it), CR 603.2 (the trigger happens for each die of 4 or more), CR 608.2c (6 or more makes a Treasure as well, instead of the token alone), CR 111.10 (the tokens).
import { readFileSync } from 'node:fs';
import { type CardDefinition, getView, TOKEN_PRESETS, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const real = (name: string): CardDefinition => {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
};
const house = real('Mr. House, President and CEO');
const FILLER = Array.from({ length: 10 }, () => 'Island');
// SYNTHETIC: a Treasure card with the ability of the token (CR 111.10a), to put on the battlefield as the scenario cannot place tokens; the Treasure tokens the roll makes are named "Treasure".
const PAID_TREASURE: CardDefinition = {
  oracleId: 'synthetic-paid-treasure',
  name: 'SYNTHETIC Paid Treasure',
  layout: 'normal',
  faces: [
    {
      ...TOKEN_PRESETS.Treasure,
      name: 'SYNTHETIC Paid Treasure',
      spell: null,
    },
  ],
  colorIdentity: [],
  support: 'supported',
};

/** Seat 0 controls Mr. House, `plains` Plains and `treasures` Treasures: the four mana of the ability come from them. */
function game(seed: number, plains: number, treasures: number) {
  const b = scenario({ seats: 3 }).seed(seed).define(house).define(PAID_TREASURE);
  b.seat(0)
    .library(...FILLER)
    .battlefield(house.name)
    .battlefield(...Array.from({ length: plains }, () => 'Plains'))
    .battlefield(...Array.from({ length: treasures }, () => PAID_TREASURE.name));
  b.seat(1).library(...FILLER);
  b.seat(2).library(...FILLER);
  return b.at('precombatMain', { active: 0 }).build();
}

type Game = ReturnType<typeof game>;
const results = (g: Game): number[] =>
  g.events.flatMap((e) => (e.kind === 'dieRolled' ? [e.result] : []));
const onBattlefield = (g: Game, name: string) =>
  getView(g.state, 0).battlefield.filter((o) => o.name === name);

const activate = (g: Game) => {
  g.act(0).activate(house.name, { pay: true });
  g.passAll();
  // Several dice that trigger it at once: the controller puts the triggers in an order (CR 603.3b), here as they come.
  for (let guard = 0; guard < 8; guard += 1) {
    const d = g.state.pending;
    if (d?.kind !== 'orderTriggers') break;
    g.act(0).orderTriggers(...d.triggers.map((_, i) => i));
    g.passAll();
  }
};

test('the card is valid', () => expect(validateCard(house)).toEqual([]));

describe('{4}, {T}: roll a die, and one more for each mana from Treasures spent', () => {
  test.each([
    [4, 0, 1],
    [2, 2, 3],
    [0, 4, 5],
  ])('%i Plains and %i Treasures: %i dice', (plains, treasures, dice) => {
    for (let seed = 1; seed <= 6; seed += 1) {
      const g = game(seed, plains, treasures);
      activate(g);
      expect(results(g), `seed ${seed}`).toHaveLength(dice);
    }
  });
});

describe('whenever you roll a 4 or higher: a 3/3 Robot, and a Treasure too for a 6 or higher', () => {
  test('each die makes a Robot for 4 or more, and a Treasure besides for 6', () => {
    let sixes = 0;
    let robotsMade = 0;
    for (let seed = 1; seed <= 12; seed += 1) {
      const g = game(seed, 0, 4);
      activate(g);
      const rolled = results(g);
      const robots = onBattlefield(g, 'Robot');
      expect(robots, `seed ${seed}: ${rolled}`).toHaveLength(rolled.filter((r) => r >= 4).length);
      for (const r of robots) {
        expect(r.power).toBe(3);
        expect(r.toughness).toBe(3);
      }
      // The four Treasures paid for the ability; the ones on the battlefield now were made by results of 6.
      expect(onBattlefield(g, 'Treasure'), `seed ${seed}: ${rolled}`).toHaveLength(
        rolled.filter((r) => r >= 6).length,
      );
      sixes += rolled.filter((r) => r >= 6).length;
      robotsMade += robots.length;
      g.expect.invariants();
    }
    // The seeds cover both outcomes, so the checks above were not all about zero.
    expect(sixes).toBeGreaterThan(0);
    expect(robotsMade).toBeGreaterThan(sixes);
  });

  test('a roll below 4 makes nothing', () => {
    for (let seed = 1; seed <= 40; seed += 1) {
      const g = game(seed, 4, 0);
      activate(g);
      const [only] = results(g);
      if (only === undefined || only >= 4) continue;
      expect(onBattlefield(g, 'Robot')).toHaveLength(0);
      expect(onBattlefield(g, 'Treasure')).toHaveLength(0);
      return;
    }
    throw new Error('no seed of the first 40 rolled below 4');
  });
});
