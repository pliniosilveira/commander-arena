// Six popular cards whose REAL Oracle text (the golden corpus's golden.jsonl) goes through the grammar as cards with no override and is played through applyAction:
// - Imperial Recruiter and Recruiter of the Guard: a search for "a creature card with power 2 or less" / "toughness 2 or less" (CR 701.23a, 208.1).
// - Akroma's Memorial: "flying, first strike, vigilance, trample, haste, and protection from black and from red" (CR 702.16a, 613.1f).
// - Kogla, the Titan Ape: "destroy target artifact or enchantment defending player controls" (CR 508.5, 115.1).
// - Sheoldred's Edict: "Each opponent sacrifices a creature token of their choice" (CR 111.1, 701.21a).
// - Jhoira's Familiar: "Historic spells you cast cost {1} less to cast" (CR 700.6, 601.2f).
// The token maker beside them is a SYNTHETIC card read by the grammar.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { validateCard } from '@commander-arena/engine';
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
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const IMPERIAL = real('Imperial Recruiter');
const GUARD = real('Recruiter of the Guard');
const MEMORIAL = real("Akroma's Memorial");
const KOGLA = real('Kogla, the Titan Ape');
const EDICT = real("Sheoldred's Edict");
const FAMILIAR = real("Jhoira's Familiar");
// SYNTHETIC: gives the opponent a creature token.
const SOLDIERS = parsed(
  'Synthetic Soldiers',
  'Sorcery',
  'Each opponent creates a 1/1 white Soldier creature token.',
  { manaCost: '{W}' },
);

test('the cards are valid', () => {
  for (const c of [IMPERIAL, GUARD, MEMORIAL, KOGLA, EDICT, FAMILIAR]) {
    expect(validateCard(c), c.name).toEqual([]);
  }
});

describe('the Recruiters: a creature card with power or toughness 2 or less', () => {
  const board = (card: CardDefinition) =>
    scenario({ seats: 2 })
      .define(card)
      .seat(0)
      .hand(card.name)
      .library('Yargle, Glutton of Urborg', 'Giant Spider', 'Youthful Knight')
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Plains', 'Plains', 'Plains')
      .seat(1)
      .library('Mountain', 'Mountain')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('Imperial Recruiter finds a creature with power 2 or less, not a bigger one', () => {
    const g = board(IMPERIAL);
    g.act(0).cast(IMPERIAL.name, { pay: true });
    g.passAll();
    expect(() =>
      g.act(0).chooseCards({ name: 'Yargle, Glutton of Urborg', seat: 0, zone: 'library' }),
    ).toThrow();
    // Giant Spider is a 2/4: its power is 2.
    g.act(0).chooseCards({ name: 'Giant Spider', seat: 0, zone: 'library' });
    expect(g.state.seats[0]?.hand.length).toBe(1);
    g.expect.zone('Giant Spider', 'hand');
    g.expect.invariants();
  });

  test('Recruiter of the Guard finds a creature with toughness 2 or less', () => {
    const g = board(GUARD);
    g.act(0).cast(GUARD.name, { pay: true });
    g.passAll();
    if (g.state.pending?.kind === 'confirmOptional') g.act(0).accept();
    expect(() =>
      g.act(0).chooseCards({ name: 'Giant Spider', seat: 0, zone: 'library' }),
    ).toThrow();
    // Youthful Knight is a 2/1.
    g.act(0).chooseCards({ name: 'Youthful Knight', seat: 0, zone: 'library' });
    g.expect.zone('Youthful Knight', 'hand');
  });
});

describe("Akroma's Memorial", () => {
  const board = () =>
    scenario({ seats: 2 })
      .define(MEMORIAL)
      .seat(0)
      .hand('Murder', 'Lightning Bolt')
      .library('Swamp', 'Swamp')
      .battlefield(MEMORIAL.name)
      .battlefield('Grizzly Bears', { label: 'mine' })
      .battlefield('Swamp', 'Swamp', 'Swamp', 'Mountain')
      .seat(1)
      .library('Mountain', 'Mountain')
      .battlefield('Grizzly Bears', { label: 'theirs' })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test("your creatures have the five keywords and protection; the opponent's do not", () => {
    const g = board();
    g.expect.derived('mine', {
      keywords: ['flying', 'firstStrike', 'vigilance', 'trample', 'haste', 'protection'],
    });
    g.expect.derived('theirs', { keywords: [] });
    g.act(0).cast('Lightning Bolt', { targets: ['theirs'], pay: true });
    g.passAll();
    expect(g.object('theirs').zone).toBe('graveyard');
  });

  test('a black spell cannot target your creature (CR 702.16b)', () => {
    const g = board();
    expect(() => g.act(0).cast('Murder', { targets: ['mine'], pay: true })).toThrow();
  });

  test('a red spell cannot target your creature (CR 702.16b)', () => {
    const g = board();
    expect(() => g.act(0).cast('Lightning Bolt', { targets: ['mine'], pay: true })).toThrow();
  });
});

describe('Kogla, the Titan Ape', () => {
  test('its attack destroys an artifact or enchantment of the defending player only', () => {
    const g = scenario({ seats: 2 })
      .define(KOGLA)
      .seat(0)
      .library('Forest', 'Forest')
      .battlefield(KOGLA.name, { label: 'kogla' })
      .battlefield('Sol Ring', { label: 'myRing' })
      .seat(1)
      .library('Mountain', 'Mountain')
      .battlefield('Sol Ring', { label: 'theirRing' })
      .battlefield('Grizzly Bears', { label: 'theirBears' })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack([{ name: KOGLA.name, seat: 0 }], { player: 1 });
    // The defending player's Sol Ring is the only legal target (not your own, not a creature), so the trigger takes it with no choice to make.
    expect(g.state.pending?.kind).not.toBe('chooseTargets');
    g.passAll();
    expect(g.object('theirRing').zone).toBe('graveyard');
    expect(g.object('myRing').zone).toBe('battlefield');
  });
});

describe("Sheoldred's Edict", () => {
  test('the token mode makes each opponent sacrifice a creature token, never a nontoken creature', () => {
    const g = scenario({ seats: 2 })
      .define(EDICT)
      .define(SOLDIERS)
      .seat(0)
      .hand(SOLDIERS.name, EDICT.name)
      .library('Swamp', 'Swamp')
      .battlefield('Plains', 'Swamp', 'Swamp')
      .seat(1)
      .library('Mountain', 'Mountain')
      .battlefield('Grizzly Bears', { label: 'theirBears' })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(SOLDIERS.name, { pay: true });
    g.passAll();
    expect(g.find({ name: 'Soldier', zone: 'battlefield' })).toHaveLength(1);
    g.act(0).cast(EDICT.name, { modes: [1], pay: true });
    g.passAll();
    if (g.state.pending?.kind === 'choosePermanent') {
      g.act(1).chooseCards({ name: 'Soldier', seat: 1, zone: 'battlefield' });
    }
    expect(g.find({ name: 'Soldier', zone: 'battlefield' })).toHaveLength(0);
    expect(g.object('theirBears').zone).toBe('battlefield');
  });
});

describe("Jhoira's Familiar", () => {
  const board = () =>
    scenario({ seats: 2 })
      .define(FAMILIAR)
      .seat(0)
      .hand('Sol Ring', 'Grizzly Bears')
      .library('Forest', 'Forest')
      .battlefield(FAMILIAR.name)
      .battlefield('Forest')
      .seat(1)
      .library('Mountain', 'Mountain')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('a historic spell (an artifact) costs {1} less; a creature that is not historic does not', () => {
    const g = board();
    // Grizzly Bears costs {1}{G}: one Forest is not enough.
    expect(() => g.act(0).cast('Grizzly Bears', { pay: true })).toThrow();
    // Sol Ring costs {1}, so {0} with the reduction: castable with the Forest untapped.
    g.act(0).cast('Sol Ring', { pay: true });
    g.passAll();
    g.expect.zone('Sol Ring', 'battlefield');
    expect(g.find({ name: 'Forest', zone: 'battlefield' })[0]?.tapped).toBe(false);
  });
});
