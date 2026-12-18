// The Auntie Ool deck (issue 1128): the REAL Oracle text of Scuzzback Scrounger ("At the beginning of your first main phase, you may blight 1. If you do, create a Treasure token.") from the
// golden corpus goes through the grammar as a card with no override, is defined in an engine scenario and is played through applyAction, so the nodes the parser writes for the real text
// are what the engine runs. Pins: CR 505.1 (the first main phase), CR 701.68a and 701.68b (Blight), CR 608.2c and 608.2d ("you may", "if you do"), CR 111.10a (Treasure).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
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

const SPIDER = 'Giant Spider'; // 2/4
const BEARS = 'Grizzly Bears'; // 2/2
const LIBRARY = Array.from({ length: 8 }, () => 'Plains');

/** The tokens `seat` controls on the battlefield. */
function tokens(g: ScenarioGame, seat: number): number {
  return Object.values(g.state.objects).filter(
    (o) => o.zone === 'battlefield' && o.token !== null && o.controller === seat,
  ).length;
}

describe('Scuzzback Scrounger', () => {
  const scrounger = real('Scuzzback Scrounger');
  const NAME = scrounger.name;

  /** Seat 0 has the Scrounger and `mine` in their draw step; two opponents (CR 101.4) watch. */
  const start = (...mine: readonly string[]) =>
    scenario({ seats: 3 })
      .define(scrounger)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(NAME, ...mine)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS)
      .seat(2)
      .library(...LIBRARY)
      .at('draw', { active: 0, turn: 3 })
      .build();

  test('the card is valid', () => {
    expect(validateCard(scrounger)).toEqual([]);
  });

  test('blighting a creature of your own at the beginning of the first main phase makes a Treasure', () => {
    const g = start(SPIDER);
    g.advanceTo('precombatMain');
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.act(0).choosePermanents(SPIDER);
    g.expect.counters(SPIDER, { '-1/-1': 1 });
    expect(tokens(g, 0)).toBe(1);
    expect(tokens(g, 1)).toBe(0);
    g.expect.invariants();
  });

  test('declining makes nothing', () => {
    const g = start();
    g.advanceTo('precombatMain');
    g.passAll();
    g.act(0).decline();
    g.expect.counters(NAME, {});
    expect(tokens(g, 0)).toBe(0);
  });

  test("it does not trigger in an opponent's first main phase", () => {
    const g = scenario({ seats: 3 })
      .define(scrounger)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(NAME)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('draw', { active: 1, turn: 3 })
      .build();
    g.advanceTo('precombatMain');
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('confirmOptional');
    expect(tokens(g, 0)).toBe(0);
  });
});
