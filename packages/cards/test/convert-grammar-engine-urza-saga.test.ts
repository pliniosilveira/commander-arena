// Urza's Saga (top 500 by popularity): the REAL Oracle text of the golden corpus goes through the grammar as a card with no override, is defined in an engine scenario and is played
// through applyAction. "(As this Saga enters and after your draw step, add a lore counter. Sacrifice after III.) I — This Saga gains "{T}: Add {C}." II — This Saga gains "{2}, {T}: Create
// a 0/0 colorless Construct artifact creature token with 'This token gets +1/+1 for each artifact you control.'" III — Search your library for an artifact card with mana cost {0} or
// {1}, put it onto the battlefield, then shuffle."
// Pins: CR 611.2a and 613.1f (a chapter's grant has no duration and is read in layer 6), CR 605.1a and 602.2 (the Saga then has a mana ability and an activated ability of its own),
// CR 111.4 and 611.3a (the Construct counts the artifacts its controller has at every moment), CR 400.7 (a Saga that returns has none of what it was given), CR 202.1 and 107.4a (a mana
// cost is not a mana value: a card with no mana cost is not one with mana cost {0}), CR 701.23 (search), CR 714.2 to 714.4 (the Saga's chapters and its sacrifice).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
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

const URZA = real("Urza's Saga");
const U = URZA.name;
const ZERO = parsed('SYNTHETIC Zero Trinket', 'Artifact', '{T}: Add {C}.', { manaCost: '{0}' });
const ONE = parsed('SYNTHETIC One Trinket', 'Artifact', '{T}: Add {C}.', { manaCost: '{1}' });
const TWO = parsed('SYNTHETIC Two Trinket', 'Artifact', '{T}: Add {C}.', { manaCost: '{2}' });
const ONE_G = parsed('SYNTHETIC Green Trinket', 'Artifact', '{T}: Add {C}.', {
  manaCost: '{1}{G}',
});
const NO_COST = parsed('SYNTHETIC Costless Trinket', 'Artifact', '{T}: Add {C}.', {
  manaCost: '',
});
const NO_COST_LAND = parsed('SYNTHETIC Costless Land', 'Land', '{T}: Add {C}.', { manaCost: '' });
const FILLER = 'Plains';

const defineAll = (b: ReturnType<typeof scenario>) =>
  [URZA, ZERO, ONE, TWO, ONE_G, NO_COST, NO_COST_LAND].reduce((acc, c) => acc.define(c), b);

/** Urza's Saga in hand with the given lands, and a library of the cards; the opponent has the given permanents. */
function start(options: { lands?: readonly string[]; library?: readonly string[] } = {}) {
  const g = defineAll(scenario())
    .seat(0)
    .hand(U)
    .battlefield(...(options.lands ?? ['Plains', 'Plains']))
    .library(FILLER, ...(options.library ?? []), FILLER, FILLER, FILLER, FILLER)
    .seat(1)
    .library(FILLER, FILLER, FILLER, FILLER, FILLER, FILLER)
    .at('precombatMain')
    .build();
  return g;
}

const resolveTop = (g: ScenarioGame) => {
  g.pass();
  g.pass();
};

test('the card is valid and is the three chapters the text says', () => {
  expect(validateCard(URZA)).toEqual([]);
  const face = URZA.faces[0];
  expect(face?.finalChapter).toBe(3);
  expect(face?.types).toEqual(['enchantment', 'land']);
  const chapters = face?.abilities.map((a) => (a.kind === 'triggered' ? a.effect.kind : a.kind));
  expect(chapters).toEqual(['grantAbility', 'grantAbility', 'search']);
});

describe('chapters I and II give the Saga abilities for good', () => {
  test('after chapter I it taps for {C}', () => {
    const g = start();
    g.act(0).playLand(U);
    resolveTop(g);
    g.act(0).tapForMana(U);
    g.expect.pool(0, 'C');
    g.expect.tapped(U);
    g.expect.invariants();
  });

  test('after chapter II it makes a Construct for {2}, {T}; the token counts artifacts live', () => {
    const g = start({ lands: ['Plains', 'Plains', 'Sol Ring'] });
    g.act(0).playLand(U);
    resolveTop(g);
    g.advanceTo('precombatMain', { turn: 5 });
    g.expect.counters(U, { lore: 2 });
    resolveTop(g);
    g.act(0).activate(U, { pay: true });
    resolveTop(g);
    g.expect.zone('Construct', 'battlefield', { seat: 0 });
    // The Construct and the Sol Ring are artifacts you control.
    g.expect.pt('Construct', 2, 2);
    g.expect.invariants();
  });

  test('a Construct counts only the artifacts of its own controller', () => {
    const g = defineAll(scenario())
      .seat(0)
      .hand(U)
      .battlefield('Plains', 'Plains')
      .library(FILLER, FILLER, FILLER, FILLER, FILLER, FILLER)
      .seat(1)
      .battlefield('Sol Ring')
      .library(FILLER, FILLER, FILLER, FILLER, FILLER, FILLER)
      .at('precombatMain')
      .build();
    g.act(0).playLand(U);
    resolveTop(g);
    g.advanceTo('precombatMain', { turn: 5 });
    resolveTop(g);
    g.act(0).activate(U, { pay: true });
    resolveTop(g);
    g.expect.pt('Construct', 1, 1);
  });
});

describe('chapter III: "an artifact card with mana cost {0} or {1}"', () => {
  /** The Saga with two lore counters is on the battlefield; chapter III has been put on the stack on turn 5. */
  function third(library: readonly string[]): ScenarioGame {
    const g = defineAll(scenario())
      .seat(0)
      .battlefield(U, { counters: { lore: 2 } })
      .library(FILLER, ...library, FILLER, FILLER, FILLER, FILLER)
      .seat(1)
      .library(FILLER, FILLER, FILLER, FILLER, FILLER, FILLER)
      .build();
    g.advanceTo('precombatMain', { turn: 5 });
    g.expect.counters(U, { lore: 3 });
    resolveTop(g);
    return g;
  }

  /** How many cards of the library the search offers. */
  const offered = (g: ScenarioGame): number => {
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error(`expected chooseCards, got ${d?.kind}`);
    return d.legal.length;
  };

  test('only the artifacts whose mana cost is {0} or {1} are offered', () => {
    const g = third([ZERO.name, ONE.name, TWO.name, ONE_G.name, NO_COST.name, NO_COST_LAND.name]);
    // {0} and {1}: not {2}, not {1}{G}, not the card with no mana cost, not the land.
    expect(offered(g)).toBe(2);
    g.act(0).chooseCards(ONE.name);
    g.expect.zone(ONE.name, 'battlefield', { seat: 0 });
    g.expect.zone(ZERO.name, 'library', { seat: 0 });
    g.expect.zone(U, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('a card with no mana cost is not offered, though its mana value is 0 (CR 202.1b)', () => {
    const g = third([NO_COST.name, NO_COST_LAND.name, ZERO.name]);
    expect(offered(g)).toBe(1);
    g.act(0).chooseCards(ZERO.name);
    g.expect.zone(ZERO.name, 'battlefield', { seat: 0 });
  });

  test('with nothing that matches the search finds nothing and the Saga is still sacrificed', () => {
    const g = third([TWO.name, ONE_G.name, NO_COST.name, NO_COST_LAND.name]);
    expect(g.state.pending?.kind).not.toBe('chooseCards');
    g.expect.zone(U, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });
});
