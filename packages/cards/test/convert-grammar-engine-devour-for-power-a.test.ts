// Devour for Power deck (issue 212), group A: Avatar of Woe, Desecrator Hag, Dreamborn Muse and Nezumi Graverobber // Nighteyes the Desecrator, played through applyAction from the
// REAL Oracle text of the golden corpus (no override). Pins: CR 601.2f (a reduction read as the cost is determined), CR 608.2d (a card chosen as the ability resolves), CR 603.2 and
// 402.1 (the hand of the player whose upkeep it is), CR 710.4 (flipping), CR 608.2c (the "if" read after the exile).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card of the golden corpus, imported through the grammar only; it must read as supported and be valid. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const BEARS = 'Grizzly Bears';

describe('Avatar of Woe', () => {
  const avatar = real('Avatar of Woe');
  const board = (mine: number, theirs: number): ScenarioGame =>
    scenario({ seats: 3 })
      .define(avatar)
      .seat(0)
      .hand(avatar.name)
      .pool('BB')
      .graveyard(...Array<string>(mine).fill(BEARS), 'Swamp')
      .seat(1)
      .graveyard(...Array<string>(theirs).fill(BEARS))
      .seat(2)
      .graveyard(...Array<string>(4).fill(BEARS))
      .at('precombatMain')
      .build();

  test('with ten creature cards in all graveyards together it costs {B}{B}', () => {
    const g = board(3, 3);
    g.act(0).cast(avatar.name, { pay: true });
    g.passAll();
    g.expect.zone(avatar.name, 'battlefield');
    g.expect.invariants();
  });

  test('with nine it costs its whole mana cost', () => {
    const g = board(2, 3);
    expect(() => g.act(0).cast(avatar.name, { pay: true })).toThrow(/cannot pay|engine rejected/);
  });
});

describe('Desecrator Hag', () => {
  const hag = real('Desecrator Hag');

  test('it returns the creature card with the greatest power, a tie being the controller’s choice', () => {
    const g = scenario({ seats: 3 })
      .define(hag)
      .seat(0)
      .hand(hag.name)
      .pool('BBGG')
      .graveyard(BEARS, BEARS, 'Llanowar Elves')
      .at('precombatMain')
      .build();
    g.act(0).cast(hag.name, { pay: true });
    g.passAll();
    expect(() => g.act(0).chooseCards('Llanowar Elves')).toThrow();
    g.act(0).chooseCards(`${BEARS}[1]`);
    expect(g.state.seats[0]?.hand).toHaveLength(1);
    expect(g.state.seats[0]?.graveyard).toHaveLength(2);
    g.expect.invariants();
  });
});

describe('Dreamborn Muse', () => {
  const muse = real('Dreamborn Muse');

  test('the player whose upkeep it is mills as many cards as they hold, its controller too', () => {
    const library = Array<string>(8).fill('Island');
    const g = scenario({ seats: 3 })
      .define(muse)
      .seat(0)
      .battlefield(muse.name)
      .hand('Island')
      .library(...library)
      .seat(1)
      .hand('Island', 'Island', 'Island')
      .library(...library)
      .seat(2)
      .library(...library)
      .at('end', { active: 0, turn: 1 })
      .build();
    const milled = () => [0, 1, 2].map((s) => g.state.seats[s]?.graveyard.length);
    g.advanceTo('upkeep', { turn: 2 });
    g.passAll();
    expect(milled()).toEqual([0, 3, 0]);
    g.expect.invariants();
  });
});

describe('Nezumi Graverobber // Nighteyes the Desecrator', () => {
  const robber = real('Nezumi Graverobber // Nighteyes the Desecrator');
  const board = (cards: number): ScenarioGame =>
    scenario({ seats: 3 })
      .define(robber)
      .seat(0)
      .battlefield(robber.name)
      .pool('BB')
      .seat(1)
      .graveyard(...Array<string>(cards).fill(BEARS))
      .seat(2)
      .graveyard('Island')
      .at('precombatMain')
      .build();
  const rob = (g: ScenarioGame) => {
    g.act(0).activate(robber.name, { targets: [`${BEARS}[0]`], pay: true });
    g.passAll();
  };
  const flipped = (g: ScenarioGame) =>
    Object.values(g.state.objects).some((o) => o.zone === 'battlefield' && o.flipped === true);

  test('taking the last card of that graveyard flips it', () => {
    const g = board(1);
    rob(g);
    expect(flipped(g)).toBe(true);
    g.expect.invariants();
  });

  test('a card left there keeps it as it is', () => {
    const g = board(2);
    rob(g);
    expect(flipped(g)).toBe(false);
    g.expect.invariants();
  });
});
