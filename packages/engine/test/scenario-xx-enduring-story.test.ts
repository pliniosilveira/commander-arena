// Storied and the enduring story (Dain, Lord of the Iron Hills): a designation a player gets, for the rest of the game, once they control three permanents that are each an artifact,
// legendary or a Saga and one of them has Storied; with it, "creatures can't attack you unless their controller pays {1} for each of those creatures".
// All cards are SYNTHETIC. The CR text of Storied was not available: the behavior follows the Scryfall rulings (unverified): a permanent counts once, a controller of three such
// permanents without Storied gets nothing, the designation stays when the permanents leave, and it is not a trigger.
// Pins: CR 704.3 (the check is made with the state-based actions), CR 508.1d and 508.1h (the attack tax), CR 603.4 and 611.3a (a condition on a static ability read afresh).
import { describe, expect, test } from 'vitest';
import type { Ability } from '../src/index';
import { isFeatureSupported, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const LORD = 'SYNTHETIC Story Lord';
const ARTIFACT = 'SYNTHETIC Story Gadget';
const LEGEND = 'SYNTHETIC Story Legend';
const SAGA = 'SYNTHETIC Story Saga';
const BOTH = 'SYNTHETIC Story Legendary Gadget';
const BEARS = 'Grizzly Bears';

const tax: Ability = {
  kind: 'static',
  static: { kind: 'attackTax', cost: [{ kind: 'mana', symbols: ['1'] }] },
  condition: {
    kind: 'playerHasDesignation',
    player: { kind: 'you' },
    designation: 'enduringStory',
  },
};
const lord = singleFaceCard({
  name: LORD,
  manaCost: ['2', 'R'],
  types: ['creature'],
  supertypes: ['legendary'],
  subtypes: ['Dwarf'],
  colors: ['R'],
  colorIdentity: ['R'],
  power: 4,
  toughness: 4,
  oracleText:
    "Vigilance\nStoried\nAs long as you have an enduring story, creatures can't attack you unless their controller pays {1} for each of those creatures.",
  abilities: [
    { kind: 'keyword', keyword: { kind: 'vigilance' } },
    { kind: 'keyword', keyword: { kind: 'storied' } },
    tax,
  ],
});
const gadget = singleFaceCard({
  name: ARTIFACT,
  manaCost: ['1'],
  types: ['artifact'],
  colors: [],
  colorIdentity: [],
  oracleText: '',
});
const legend = singleFaceCard({
  name: LEGEND,
  manaCost: ['1', 'G'],
  types: ['creature'],
  supertypes: ['legendary'],
  subtypes: ['Elf'],
  colors: ['G'],
  colorIdentity: ['G'],
  power: 1,
  toughness: 1,
  oracleText: '',
});
const saga = singleFaceCard({
  name: SAGA,
  manaCost: ['1', 'W'],
  types: ['enchantment'],
  subtypes: ['Saga'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText: '',
});
const both = singleFaceCard({
  name: BOTH,
  manaCost: ['2'],
  types: ['artifact'],
  supertypes: ['legendary'],
  colors: [],
  colorIdentity: [],
  oracleText: '',
});

function board(seat0: readonly string[], seat1: readonly string[] = []) {
  return scenario()
    .define(lord)
    .define(gadget)
    .define(legend)
    .define(saga)
    .define(both)
    .seat(0)
    .library('Plains', { count: 4 })
    .battlefield(...seat0)
    .seat(1)
    .library('Plains', { count: 4 })
    .battlefield(...seat1)
    .at('precombatMain', { active: 0, turn: 3 });
}
const has = (g: { state: { seats: readonly { enduringStory?: true }[] } }, seat: number) =>
  g.state.seats[seat]?.enduringStory === true;

describe('the card is valid and the features are supported', () => {
  test('validate', () => expect(validateCard(lord)).toEqual([]));
  test.each(['keyword:storied'] as const)('%s', (ref) =>
    expect(isFeatureSupported(ref)).toBe(true),
  );
});

describe('getting an enduring story', () => {
  test('three permanents that are an artifact, a legendary and a Saga, one with Storied: the Lord is the legendary one', () => {
    const g = board([LORD, ARTIFACT, SAGA]).build();
    g.passAll();
    expect(has(g, 0)).toBe(true);
    expect(has(g, 1)).toBe(false);
  });

  test('two are not enough', () => {
    const g = board([LORD, ARTIFACT]).build();
    g.passAll();
    expect(has(g, 0)).toBe(false);
  });

  test('a permanent that is a legendary artifact counts once', () => {
    const g = board([LORD, BOTH]).build();
    g.passAll();
    expect(has(g, 0)).toBe(false);
  });

  test('three permanents without a permanent with Storied are not an enduring story', () => {
    const g = board([LEGEND, ARTIFACT, SAGA]).build();
    g.passAll();
    expect(has(g, 0)).toBe(false);
  });

  test("another player's permanents do not count", () => {
    const g = board([LORD], [ARTIFACT, SAGA, BOTH]).build();
    g.passAll();
    expect(has(g, 0)).toBe(false);
    expect(has(g, 1)).toBe(false);
  });
});

describe('"As long as you have an enduring story, creatures can\'t attack you unless their controller pays {1}"', () => {
  // The attacker is the opponent's, on its own turn.
  function attackSetup(story: boolean) {
    return scenario()
      .define(lord)
      .define(gadget)
      .define(legend)
      .define(saga)
      .define(both)
      .seat(0)
      .library('Plains', { count: 4 })
      .battlefield(...(story ? [LORD, ARTIFACT, SAGA] : [LORD]))
      .seat(1)
      .library('Plains', { count: 4 })
      .battlefield(BEARS, 'Mountain', 'Mountain')
      .at('precombatMain', { active: 1, turn: 4 })
      .build();
  }
  test('with the designation an attacker costs {1}', () => {
    const g = attackSetup(true);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(1).attack(BEARS);
    expect(g.state.pending).toMatchObject({
      kind: 'payMana',
      purpose: 'attackTax',
      totalCost: ['1'],
    });
  });
  test('without it the attack is free', () => {
    const g = attackSetup(false);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(1).attack(BEARS);
    g.expect.pending('priority', 1);
  });
});
