// SYNTHETIC Joyful Reunion (`synthetic-happily-ever-after.ts`, the AST of Happily Ever After): "At the beginning of your upkeep, if there are five colors among permanents you
// control, there are six or more card types among permanents you control and/or cards in your graveyard, and your life total is greater than or equal to your starting life
// total, you win the game." Each of the three conditions is played in its win and no-win case.
// Pins: CR 603.4 (an intervening "if" is read when the trigger would trigger), CR 105.2 (five colors, colorless is no color), CR 205.2a (card types, each once), CR 119.1 and
// CR 903.7 (a life total against the starting life total), CR 104.2b (an effect may state that a player wins the game).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

const CARD = 'SYNTHETIC Joyful Reunion';
const LIB = ['Island', 'Island', 'Island', 'Island', 'Island', 'Island'] as const;
const BLUE_BLACK = 'Lord of the Nazgûl';
const RED = 'Raging Goblin';
const GREEN = 'Grizzly Bears';
const BOLT = 'Lightning Bolt';
const SORCERY = 'Divination';

/** Seat 0 controls the card (white), a blue-black creature, a red creature, a green creature, a land and an artifact; its graveyard holds an instant and a sorcery. */
function game(
  opts: {
    battlefield?: readonly string[];
    graveyard?: readonly string[];
    life?: number;
    theirs?: readonly string[];
  } = {},
): ScenarioGame {
  const b = scenario()
    .seat(0)
    .library(...LIB)
    .battlefield(CARD);
  for (const name of opts.battlefield ?? [BLUE_BLACK, RED, GREEN, 'Island', 'Sol Ring']) {
    b.battlefield(name);
  }
  b.graveyard(...(opts.graveyard ?? [BOLT, SORCERY]));
  if (opts.life !== undefined) b.life(opts.life);
  b.seat(1).library(...LIB);
  for (const name of opts.theirs ?? []) b.battlefield(name);
  // The end of the other seat's turn: the next upkeep is seat 0's.
  return b.at('end', { active: 1, turn: 1 }).build();
}

const wins = (g: ScenarioGame): void => {
  g.advanceTo('upkeep');
  g.expect.stack([`${CARD} (ability)`]);
  g.passAll();
  g.expect.gameOver({ win: 0 });
};

const noTrigger = (g: ScenarioGame): void => {
  g.advanceTo('upkeep');
  g.expect.stack([]);
};

test('the card is valid', () => {
  expect(validateCard(syntheticCard(CARD))).toEqual([]);
});

describe('all three conditions hold', () => {
  test('five colors, six card types among the battlefield and the graveyard, and the starting life total: the controller wins', () => {
    wins(game());
  });

  test('more life than the starting life total is enough', () => {
    wins(game({ life: 55 }));
  });
});

describe('the colors among permanents you control', () => {
  test('four colors do not trigger it', () => {
    noTrigger(game({ battlefield: [BLUE_BLACK, GREEN, 'Island', 'Sol Ring'] }));
  });

  test('a color only a permanent of an opponent has does not count', () => {
    noTrigger(game({ battlefield: [BLUE_BLACK, GREEN, 'Island', 'Sol Ring'], theirs: [RED] }));
  });

  test('colorless permanents and lands are no color', () => {
    noTrigger(game({ battlefield: [BLUE_BLACK, GREEN, 'Island', 'Sol Ring', 'Plains'] }));
  });
});

describe('the card types among permanents you control and/or cards in your graveyard', () => {
  test('five card types do not trigger it', () => {
    noTrigger(game({ graveyard: [BOLT] }));
  });

  test('neither the battlefield nor the graveyard has six alone: the types of both are counted, each once', () => {
    // Battlefield: enchantment, creature, land, artifact. Graveyard: instant, sorcery, and a creature and a land again (counted once).
    wins(game({ graveyard: [BOLT, SORCERY, GREEN, 'Island'] }));
  });

  test('the cards of the graveyard of an opponent do not count', () => {
    const b = scenario()
      .seat(0)
      .library(...LIB)
      .battlefield(CARD);
    for (const name of [BLUE_BLACK, RED, GREEN, 'Island', 'Sol Ring']) b.battlefield(name);
    // The instant is in my graveyard, the sorcery in the opponent's: five card types of mine.
    noTrigger(
      b
        .graveyard(BOLT)
        .seat(1)
        .library(...LIB)
        .graveyard(SORCERY)
        .at('end', { active: 1, turn: 1 })
        .build(),
    );
  });

  test('with no artifact there are five card types', () => {
    // Without the artifact and with only the instant and sorcery in the graveyard: enchantment, creature, land, instant, sorcery are five.
    noTrigger(game({ battlefield: [BLUE_BLACK, RED, GREEN, 'Island'] }));
  });
});

describe('the life total against the starting life total', () => {
  test('exactly the starting life total is "greater than or equal to"', () => {
    wins(game({ life: 40 }));
  });

  test('one life below the starting life total does not trigger it', () => {
    noTrigger(game({ life: 39 }));
  });
});
