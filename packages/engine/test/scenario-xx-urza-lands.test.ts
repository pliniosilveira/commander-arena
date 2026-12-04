// The Urza's lands: "{T}: Add {C}. If you control an Urza's Power-Plant and an Urza's Tower, add {C}{C} instead." Each one makes more mana while its controller controls a land of
// each of the other two kinds (`ManaAbility.instead` with an `and` of two land-type counts). Pins: CR 205.3i (land types), CR 605.3b and 608.2c (the mana ability reads the game as it
// resolves), CR 109.4 (you control it). All cards are SYNTHETIC (src/cards/fixtures/synthetic-urza-lands.ts).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const MINE = "SYNTHETIC Urza's Mine";
const PLANT = "SYNTHETIC Urza's Power-Plant";
const TOWER = "SYNTHETIC Urza's Tower";
const ALL = 'SYNTHETIC Every-Kind Land';

describe('the cards are valid', () => {
  test.each([MINE, PLANT, TOWER, ALL])('%s', (name) => {
    expect(validateCard(syntheticCard(name))).toEqual([]);
  });
});

describe('each land makes more mana only with the other two kinds', () => {
  test('alone, each makes {C}', () => {
    for (const name of [MINE, PLANT, TOWER]) {
      const g = scenario().seat(0).battlefield(name).build();
      g.act(0).tapForMana(name);
      g.expect.pool(0, 'C');
    }
  });

  test('with only one of the other two, still {C}', () => {
    const g = scenario().seat(0).battlefield(MINE, PLANT).build();
    g.act(0).tapForMana(MINE);
    g.expect.pool(0, 'C');
  });

  test('with all three, the Mine and the Power-Plant make {C}{C} and the Tower {C}{C}{C}', () => {
    const g = scenario().seat(0).battlefield(MINE, PLANT, TOWER).build();
    g.act(0).tapForMana(MINE);
    g.expect.pool(0, 'CC');
    g.act(0).tapForMana(PLANT);
    g.expect.pool(0, 'CCCC');
    g.act(0).tapForMana(TOWER);
    g.expect.pool(0, 'CCCCCCC');
  });

  test('a land with all three kinds is each of the others the ability asks for', () => {
    const g = scenario().seat(0).battlefield(TOWER, ALL).build();
    g.act(0).tapForMana(TOWER);
    g.expect.pool(0, 'CCC');
  });

  test("an opponent's lands do not count (CR 109.4: you control them), whoever the opponent is", () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .battlefield(MINE)
      .seat(1)
      .battlefield(PLANT)
      .seat(2)
      .battlefield(TOWER)
      .build();
    g.act(0).tapForMana(MINE);
    g.expect.pool(0, 'C');
  });

  test('it follows the board: the second land tapped makes more once the third has arrived', () => {
    const g = scenario().seat(0).battlefield(MINE, PLANT).hand(TOWER).build();
    g.act(0).tapForMana(MINE);
    g.expect.pool(0, 'C');
    g.act(0).playLand(TOWER);
    g.act(0).tapForMana(PLANT);
    g.expect.pool(0, 'CCC');
  });
});
