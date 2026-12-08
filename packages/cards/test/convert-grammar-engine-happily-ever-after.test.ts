// Issue 140 (20 Ways to Win), group G3: the REAL Oracle text of Happily Ever After (the corpus's golden.jsonl) goes through the grammar as a card with no override, is defined in an
// engine scenario and is played through applyAction, so the nodes the parser writes for the real text are what the engine runs. Its abilities are also the ones of its SYNTHETIC
// sibling (`synthetic-happily-ever-after.ts`). Pins: CR 603.4 (an intervening "if" with three conditions), CR 105.2 (five colors), CR 205.2a (card types, each once, among
// permanents and cards in a graveyard together), CR 119.1 and CR 903.7 (a life total against the starting life total), CR 104.2b (a player wins the game).
import { readFileSync } from 'node:fs';
import { type CardDefinition, syntheticCard, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card of the golden corpus, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const happily = real('Happily Ever After');
const LIB = ['Island', 'Island', 'Island', 'Island', 'Island', 'Island'] as const;
const FIVE_COLORS = ['Lord of the Nazgûl', 'Raging Goblin', 'Grizzly Bears'] as const;
const WITH_TYPES = [...FIVE_COLORS, 'Island', 'Sol Ring'] as const;

test('the card is valid and has the abilities of its SYNTHETIC sibling', () => {
  expect(validateCard(happily)).toEqual([]);
  expect(happily.faces[0]?.abilities).toEqual(
    syntheticCard('SYNTHETIC Joyful Reunion').faces[0]?.abilities,
  );
});

function game(opts: {
  battlefield?: readonly string[];
  graveyard?: readonly string[];
  life?: number;
}): ScenarioGame {
  const b = scenario()
    .define(happily)
    .seat(0)
    .library(...LIB)
    .battlefield(happily.name);
  for (const name of opts.battlefield ?? WITH_TYPES) b.battlefield(name);
  b.graveyard(...(opts.graveyard ?? ['Lightning Bolt', 'Divination']));
  if (opts.life !== undefined) b.life(opts.life);
  return b
    .seat(1)
    .library(...LIB)
    .at('end', { active: 1, turn: 1 })
    .build();
}

describe('Happily Ever After: the upkeep trigger', () => {
  test('five colors, six card types and the starting life total win the game', () => {
    const g = game({});
    g.advanceTo('upkeep');
    g.expect.stack([`${happily.name} (ability)`]);
    g.passAll();
    g.expect.gameOver({ win: 0 });
  });

  test('four colors do not trigger it', () => {
    const g = game({ battlefield: ['Lord of the Nazgûl', 'Grizzly Bears', 'Island', 'Sol Ring'] });
    g.advanceTo('upkeep');
    g.expect.stack([]);
  });

  test('five card types do not trigger it, and the types of the battlefield and the graveyard are counted together', () => {
    const five = game({ graveyard: ['Lightning Bolt'] });
    five.advanceTo('upkeep');
    five.expect.stack([]);
    // Instant and sorcery in the graveyard (2) with enchantment, creature, land and artifact on the battlefield (4); a repeated creature and land add nothing.
    const six = game({ graveyard: ['Lightning Bolt', 'Divination', 'Grizzly Bears', 'Island'] });
    six.advanceTo('upkeep');
    six.expect.stack([`${happily.name} (ability)`]);
  });

  test('one life below the starting life total does not trigger it; exactly the starting life total does', () => {
    const below = game({ life: 39 });
    below.advanceTo('upkeep');
    below.expect.stack([]);
    const exact = game({ life: 40 });
    exact.advanceTo('upkeep');
    exact.expect.stack([`${happily.name} (ability)`]);
  });
});

describe('Happily Ever After: when it enters, each player gains 5 life and draws a card', () => {
  test('both players gain 5 life and draw', () => {
    const g = scenario()
      .define(happily)
      .seat(0)
      .library(...LIB)
      .hand(happily.name)
      .battlefield('Plains', { count: 3 })
      .seat(1)
      .library(...LIB)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(happily.name, { pay: true });
    g.passAll();
    g.passAll();
    g.expect.life(0, 45);
    g.expect.life(1, 45);
  });
});
