// Jailbreak (Obscura Operation deck, issue 174): the REAL Oracle text (the corpus's golden.jsonl) goes through the grammar as a card with no override, is defined in an engine scenario
// and is played through applyAction. Pins: CR 115.1 (targets), CR 404.1 and 108.3 (a card in a graveyard is its owner's), CR 110.2a (it enters under its owner's control), CR 603.12 and
// 603.3d (the second ability is chosen after the first card entered, and reads the mana value of that permanent), CR 202.3 (mana value).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const jailbreak = real('Jailbreak');
const BEARS = 'Grizzly Bears'; // mana value 2
const SPIDER = 'Giant Spider'; // mana value 4
const FOREST = 'Forest'; // mana value 0
const DIVINATION = 'Divination';
const BIG = 'SYNTHETIC Big Beast';
const big = parsed(BIG, 'Creature — Beast', '', {
  manaCost: '{5}{G}',
  power: '6',
  toughness: '6',
});
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

describe('Jailbreak', () => {
  test('is valid', () => {
    expect(validateCard(jailbreak)).toEqual([]);
  });

  /** Seat 0 casts Jailbreak; the graveyards are given by seat (a third seat only when `third` is given). */
  const board = (
    theirs: readonly string[],
    mine: readonly string[],
    third: readonly string[] | null = null,
  ) => {
    const s = scenario({ seats: third === null ? 2 : 3 })
      .define(jailbreak)
      .define(big)
      .seat(0)
      .library(...LIBRARY)
      .hand(jailbreak.name)
      .battlefield('Plains', { count: 4 })
      .graveyard(...mine)
      .seat(1)
      .library(...LIBRARY)
      .graveyard(...theirs);
    return (
      third === null
        ? s
        : s
            .seat(2)
            .library(...LIBRARY)
            .graveyard(...third)
    )
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  };

  test('returns the card to the battlefield under its owner’s control, then a card of my graveyard of equal or lesser mana value', () => {
    const g = board([SPIDER], [BEARS, FOREST, BIG]);
    g.act(0).cast(jailbreak.name, { pay: true, targets: [SPIDER] });
    g.passAll();
    g.expect.zone(SPIDER, 'battlefield', { seat: 1 });
    // The second ability goes on the stack with its target chosen now: the Spider's mana value is 4, so the 6-mana creature is no target.
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets(BEARS);
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(BIG, 'graveyard', { seat: 0 });
    g.expect.zone(FOREST, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('a card with a greater mana value than the one that entered is not a legal target', () => {
    const g = board([BEARS], [SPIDER]);
    g.act(0).cast(jailbreak.name, { pay: true, targets: [BEARS] });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    // The only card of my graveyard has mana value 4, above 2: the ability has no target and is removed.
    g.expect.stack([]);
    g.expect.zone(SPIDER, 'graveyard', { seat: 0 });
  });

  test('"up to one": choosing no target returns nothing', () => {
    const g = board([SPIDER], [BEARS]);
    g.act(0).cast(jailbreak.name, { pay: true, targets: [SPIDER] });
    g.passAll();
    g.act(0).chooseTargets();
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.zone(SPIDER, 'battlefield', { seat: 1 });
  });

  test('only a permanent card of an opponent’s graveyard is a target of the spell', () => {
    const g = board([DIVINATION, BEARS], [SPIDER], [BIG]);
    // A sorcery card is no permanent card, and my own graveyard is not an opponent's: only the two permanent cards of the opponents can be chosen.
    g.act(0).cast(jailbreak.name, { pay: true, targets: [BIG] });
    g.passAll();
    g.expect.zone(BIG, 'battlefield', { seat: 2 });
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets(SPIDER);
    g.passAll();
    g.expect.zone(SPIDER, 'battlefield', { seat: 0 });
    g.expect.zone(DIVINATION, 'graveyard', { seat: 1 });
  });
});
