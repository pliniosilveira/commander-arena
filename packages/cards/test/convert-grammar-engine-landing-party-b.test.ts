// The Landing Party deck (group B): real cards of the golden corpus go through the grammar with no override (NO_OVERRIDES) and are played through applyAction.
// Pins: CR 702.41a (affinity for a creature type), CR 207.2c (landfall), CR 122.1 (counters), CR 903.3 and 202.3 (the mana value of the commanders a player controls), CR 106.1b (mana of one color). SYNTHETIC cards (names start with "SYNTHETIC") stand in for the board.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = cards.find((candidate) => candidate.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const LIBRARY = Array.from({ length: 8 }, () => 'Plains');
const BEARS = 'Grizzly Bears';

describe('Amanda Grayson, Logic’s Link: affinity for Vulcans and landfall', () => {
  const amanda = real('Amanda Grayson, Logic\'s Link');
  const vulcan = parsed('SYNTHETIC Vulcan Scholar', 'Creature — Vulcan', '', {
    manaCost: '{1}',
    power: '1',
    toughness: '1',
  });

  test('valid, and the keyword counts the Vulcans of its controller', () => {
    expect(validateCard(amanda)).toEqual([]);
    expect(JSON.stringify(amanda.faces[0]?.abilities[0])).toContain('Vulcan');
  });

  const board = (withVulcan: boolean) =>
    scenario()
      .define(amanda)
      .define(vulcan)
      .seat(0)
      .library(...LIBRARY)
      .hand(amanda.name)
      .battlefield('Forest', { count: 3 })
      .battlefield(...(withVulcan ? [vulcan.name] : []))
      .seat(1)
      .library(...LIBRARY)
      .battlefield(vulcan.name)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('one Vulcan you control makes her cost {2}{G}: three Forests pay', () => {
    const g = board(true);
    g.act(0).cast(amanda.name, { pay: true });
    g.passAll();
    g.expect.zone(amanda.name, 'battlefield', { seat: 0 });
  });

  test('without a Vulcan of yours (an opponent’s does not count) three Forests do not pay {3}{G}', () => {
    const g = board(false);
    expect(() => g.act(0).cast(amanda.name, { pay: true })).toThrow();
  });

  test('landfall puts two +1/+1 counters on the target creature you control', () => {
    const g = scenario()
      .define(amanda)
      .seat(0)
      .library(...LIBRARY)
      .hand('Forest')
      .battlefield(amanda.name)
      .battlefield(BEARS)
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).playLand('Forest');
    g.act(0).chooseTargets({ name: BEARS, zone: 'battlefield' });
    g.passAll();
    g.expect.pt(BEARS, 4, 4);
  });
});

describe('Command Chair: mana equal to the greatest mana value among commanders you control', () => {
  const chair = real('Command Chair');
  const FOUR = parsed('SYNTHETIC Four Drop', 'Creature — Human', '', {
    manaCost: '{3}{G}',
    power: '2',
    toughness: '2',
  });

  test('valid, and the second mana ability reads the commanders you control', () => {
    expect(validateCard(chair)).toEqual([]);
  });

  // `mine` adds to seat 0's side of the table before seat 1 is set up.
  const board = (mine: (b: ReturnType<typeof scenario>) => ReturnType<typeof scenario>) =>
    mine(
      scenario()
        .define(chair)
        .define(FOUR)
        .seat(0)
        .library(...LIBRARY)
        .battlefield(chair.name),
    )
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 1 });

  test('the first ability adds three mana of one color', () => {
    const g = board((b) => b).build();
    g.act(0).tapForMana(chair.name, { ability: 1, color: 'R' });
    g.expect.pool(0, 'RRR');
  });

  test('with a commander on the battlefield it adds mana equal to its mana value, all of one color', () => {
    const g = board((b) => b.battlefield(FOUR.name, { commander: true })).build();
    g.act(0).tapForMana(chair.name, { ability: 2, color: 'G' });
    g.expect.pool(0, 'GGGG');
  });

  test('the greatest of two commanders counts', () => {
    const g = board((b) =>
      b.battlefield(FOUR.name, { commander: true }).battlefield(BEARS, { commander: true }),
    ).build();
    g.act(0).tapForMana(chair.name, { ability: 2, color: 'G' });
    g.expect.pool(0, 'GGGG');
  });

  test('a commander still in the command zone is not one you control: nothing is added', () => {
    const g = board((b) => b.commander(FOUR.name)).build();
    // an amount of 0 is an empty outcome: the engine offers no activation that adds nothing
    expect(() => g.act(0).tapForMana(chair.name, { ability: 2, color: 'G' })).toThrow(
      /cannot make G mana/,
    );
  });

  test('an opponent’s commander is not one you control: nothing is added', () => {
    const g = scenario()
      .define(chair)
      .define(FOUR)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(chair.name)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(FOUR.name, { commander: true })
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    // an amount of 0 is an empty outcome: the engine offers no activation that adds nothing
    expect(() => g.act(0).tapForMana(chair.name, { ability: 2, color: 'G' })).toThrow(
      /cannot make G mana/,
    );
  });

  test('control, not ownership: an opponent’s commander I control counts, my own commander they control does not (CR 108.4, 903.3)', () => {
    const stolen = scenario()
      .define(chair)
      .define(FOUR)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(chair.name)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(FOUR.name, { commander: true, controller: 0 })
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    stolen.act(0).tapForMana(chair.name, { ability: 2, color: 'G' });
    stolen.expect.pool(0, 'GGGG');
    const lost = scenario()
      .define(chair)
      .define(FOUR)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(chair.name)
      .battlefield(FOUR.name, { commander: true, controller: 1 })
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    expect(() => lost.act(0).tapForMana(chair.name, { ability: 2, color: 'G' })).toThrow(
      /cannot make G mana/,
    );
  });

  test('with no commander at all nothing is added', () => {
    const g = board((b) => b).build();
    // an amount of 0 is an empty outcome: the engine offers no activation that adds nothing
    expect(() => g.act(0).tapForMana(chair.name, { ability: 2, color: 'G' })).toThrow(
      /cannot make G mana/,
    );
  });
});
