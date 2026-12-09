// Raining Cats and Dogs deck, group G4a (issue 147): Jetmir, Nexus of Revels; Fleetfoot Panther; Temur Sabertooth; Seht's Tiger. The real cards go through the grammar with no override,
// are validated and are played through applyAction on a table of three seats. Pins CR 611.3a and 613.4c (a conditional static ability that adds to another), CR 105.1 and 608.2d
// (a color said before the noun with "or" is any of them; the controller chooses as the effect resolves), CR 608.2c ("if you do"), CR 702.16b and 702.16e (a player's protection from a color).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = cards.find((candidate) => candidate.name.startsWith(name));
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const JETMIR = real('Jetmir, Nexus of Revels');
const PANTHER = real('Fleetfoot Panther');
const SABERTOOTH = real('Temur Sabertooth');
const TIGER = real("Seht's Tiger");
const BEARS = 'Grizzly Bears';
const GOBLIN = 'Raging Goblin';
const BOLT = 'Lightning Bolt';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

describe('the four cards are supported and validate', () => {
  test.each([JETMIR, PANTHER, SABERTOOTH, TIGER])('$name', (card) => {
    expect(validateCard(card)).toEqual([]);
  });
});

describe('Jetmir, Nexus of Revels', () => {
  const withCreatures = (bears: number) => {
    let b = scenario({ seats: 3 })
      .define(JETMIR)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(JETMIR.name);
    for (let i = 0; i < bears; i += 1) b = b.battlefield(BEARS);
    return b
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
  };

  test('two creatures: nothing yet', () => {
    const g = withCreatures(1);
    g.expect.pt({ name: BEARS, seat: 0, nth: 0 }, 2, 2);
    g.expect.derived({ name: BEARS, seat: 0, nth: 0 }, { keywords: [] });
  });

  test('three creatures: +1/+0 and vigilance', () => {
    const g = withCreatures(2);
    g.expect.pt({ name: BEARS, seat: 0, nth: 0 }, 3, 2);
    g.expect.derived({ name: BEARS, seat: 0, nth: 0 }, { keywords: ['vigilance'] });
  });

  test('six creatures: the second line adds +1/+0 and trample', () => {
    const g = withCreatures(5);
    g.expect.pt({ name: BEARS, seat: 0, nth: 0 }, 4, 2);
    g.expect.derived({ name: BEARS, seat: 0, nth: 0 }, { keywords: ['vigilance', 'trample'] });
  });

  test('nine creatures: the third line adds +1/+0 and double strike', () => {
    const g = withCreatures(8);
    g.expect.pt({ name: BEARS, seat: 0, nth: 0 }, 5, 2);
    g.expect.derived(
      { name: BEARS, seat: 0, nth: 0 },
      { keywords: ['vigilance', 'trample', 'doubleStrike'] },
    );
  });

  test("an opponent's creature gets none of it", () => {
    const g = withCreatures(8);
    g.expect.pt({ name: BEARS, seat: 1 }, 2, 2);
  });
});

describe('Fleetfoot Panther', () => {
  const board = (creatures: readonly string[]) => {
    let b = scenario({ seats: 3 })
      .define(PANTHER)
      .seat(0)
      .hand(PANTHER.name)
      .library(...LIBRARY)
      .battlefield('Forest')
      .battlefield('Forest')
      .battlefield('Plains');
    for (const c of creatures) b = b.battlefield(c);
    return b
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
  };

  test('returns a green creature you control to its owner hand', () => {
    const g = board([BEARS]);
    g.act(0).cast(PANTHER.name, { pay: true });
    g.passAll();
    g.act(0).choosePermanents(BEARS);
    g.expect.zone(BEARS, 'hand', { seat: 0 });
    g.expect.zone(PANTHER.name, 'battlefield', { seat: 0 });
  });

  test('a red creature is not a choice: with only the Panther and a red creature, the Panther itself goes back', () => {
    const g = board([GOBLIN]);
    g.act(0).cast(PANTHER.name, { pay: true });
    g.passAll();
    g.expect.zone(GOBLIN, 'battlefield', { seat: 0 });
    g.expect.zone(PANTHER.name, 'hand', { seat: 0 });
  });

  test('with a red and a green creature the green one is the one that can be returned', () => {
    const g = board([GOBLIN, BEARS]);
    g.act(0).cast(PANTHER.name, { pay: true });
    g.passAll();
    g.act(0).choosePermanents(BEARS);
    g.expect.zone(GOBLIN, 'battlefield', { seat: 0 });
    g.expect.zone(BEARS, 'hand', { seat: 0 });
    g.expect.zone(PANTHER.name, 'battlefield', { seat: 0 });
  });
});

describe('Temur Sabertooth', () => {
  const board = () =>
    scenario({ seats: 3 })
      .define(SABERTOOTH)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(SABERTOOTH.name)
      .battlefield(BEARS)
      .battlefield('Forest')
      .battlefield('Forest')
      .battlefield('Forest')
      .battlefield('Forest')
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('returning another creature makes it indestructible until end of turn', () => {
    const g = board();
    g.act(0).activate(SABERTOOTH.name).pay();
    g.passAll();
    g.act(0).accept();
    g.expect.zone(BEARS, 'hand', { seat: 0 });
    g.expect.derived(SABERTOOTH.name, { keywords: ['indestructible'] });
  });

  test('declining returns nothing and gives nothing', () => {
    const g = board();
    g.act(0).activate(SABERTOOTH.name).pay();
    g.passAll();
    g.act(0).decline();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.derived(SABERTOOTH.name, { keywords: [] });
  });
});

describe("Seht's Tiger", () => {
  const board = () =>
    scenario({ seats: 3 })
      .define(TIGER)
      .seat(0)
      .hand(TIGER.name, BOLT)
      .library(...LIBRARY)
      .battlefield('Plains')
      .battlefield('Plains')
      .battlefield('Forest')
      .battlefield('Forest')
      .battlefield('Mountain')
      .battlefield('Mountain')
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('protection from red: a red spell can no longer target you until end of turn', () => {
    const g = board();
    g.act(0).cast(TIGER.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption('R');
    expect(() => g.act(0).cast(BOLT, { targets: [{ player: 0 }], pay: true })).toThrow();
    g.act(0).cancel();
    // Another player is not protected.
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
  });

  test('protection from another color leaves a red spell free to target you', () => {
    const g = board();
    g.act(0).cast(TIGER.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption('U');
    g.act(0).cast(BOLT, { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.life(0, 37);
  });
});
