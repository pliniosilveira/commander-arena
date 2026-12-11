// The Landing Party deck (group B): real cards of the golden corpus go through the grammar with no override (NO_OVERRIDES) and are played through applyAction.
// Pins: CR 702.41a (affinity for a creature type), CR 207.2c (landfall), CR 122.1 (counters). SYNTHETIC cards (names start with "SYNTHETIC") stand in for the board.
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
