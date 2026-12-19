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

describe('Dawnhand Dissident', () => {
  const dissident = real('Dawnhand Dissident');
  const NAME = dissident.name;
  const fromExile = (name: string, seat = 0) => ({ name, zone: 'exile' as const, seat });

  /** Seat 0 has the Dissident, four Forests and the Spider with `counters`; their graveyard holds the Bears and a Lightning Bolt; seat 1 has a Serra Angel there. */
  const start = (counters: Readonly<Record<string, number>>) =>
    scenario({ seats: 3 })
      .define(dissident)
      .seat(0)
      .library(...LIBRARY)
      .graveyard(BEARS, 'Lightning Bolt')
      .battlefield(NAME, 'Forest', 'Forest', 'Forest', 'Forest')
      .battlefield(SPIDER, { counters })
      .seat(1)
      .library(...LIBRARY)
      .graveyard('Serra Angel')
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  /** "{T}, Blight 2: Exile target card from a graveyard.": the -1/-1 counters go on the Spider (the Dissident is the other creature). */
  const exileWith = (g: ScenarioGame, card: string, seat: number) => {
    g.act(0).activate(NAME, { ability: 1, targets: [{ name: card, zone: 'graveyard', seat }] });
    if (g.state.pending?.kind === 'choosePermanent') g.act(0).choosePermanents(SPIDER);
    g.passAll();
    g.expect.zone(card, 'exile', { seat });
  };

  test('the card is valid', () => {
    expect(validateCard(dissident)).toEqual([]);
  });

  test('a creature card you own it exiled is cast by removing three counters from among your creatures', () => {
    const g = start({ '+1/+1': 5 });
    exileWith(g, BEARS, 0);
    // Blight 2 put two -1/-1 counters on the Spider; they and two +1/+1 counters cancel out (CR 704.5q).
    g.expect.counters(SPIDER, { '+1/+1': 3 });
    g.expect.legal(0, { cast: fromExile(BEARS) });
    g.act(0).cast(fromExile(BEARS), { pay: true });
    g.expect.counters(SPIDER, {});
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('with fewer than three counters left it cannot be cast this way', () => {
    const g = start({ '+1/+1': 4 });
    exileWith(g, BEARS, 0);
    g.expect.illegal(0, { cast: fromExile(BEARS) });
  });

  test("an instant it exiled, or an opponent's creature card, cannot be cast with it", () => {
    const g = start({ '+1/+1': 9 });
    exileWith(g, 'Lightning Bolt', 0);
    g.expect.illegal(0, { cast: fromExile('Lightning Bolt') });
    const h = start({ '+1/+1': 9 });
    exileWith(h, 'Serra Angel', 1);
    h.expect.illegal(0, { cast: fromExile('Serra Angel', 1) });
  });
});
