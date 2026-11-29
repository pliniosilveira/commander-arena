// Bag of Devouring and Fevered Suspicion (deck support, Planar Portal): the REAL Oracle text of the golden corpus goes through the grammar as a card with no override, reads as supported,
// is defined in an engine scenario and is played through applyAction, so the nodes the parser writes are what the engine runs. Pins: CR 701.21 and 603.10a (the sacrifice trigger; the card
// is exiled from the graveyard), CR 607.2a (cards exiled with the permanent), CR 706.2 (the natural result of the d10), CR 608.2d (the choice), CR 400.3 (each card goes to its owner's
// hand), CR 701.13 (exile until a nonland card), CR 608.2g and 118.9 (any number of spells cast without paying their mana costs), CR 702.88 (Rebound), CR 101.4 and 115 (three seats).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const CARDS = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const card = CARDS.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the fixture`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const BAG = real('Bag of Devouring');
const FEVERED = real('Fevered Suspicion');
const BEARS = 'Grizzly Bears'; // {1}{G} creature
const SPIDER = 'Giant Spider'; // {3}{G} creature
const SOL_RING = 'Sol Ring';
const FILLER = Array.from({ length: 20 }, () => 'Plains');

describe('Bag of Devouring', () => {
  test('is valid', () => {
    expect(validateCard(BAG)).toEqual([]);
  });

  const table = (seed = 1) =>
    scenario({ seats: 3 })
      .define(BAG)
      .seed(seed)
      .seat(0)
      .library(...FILLER)
      .battlefield(BAG.name, 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp')
      .battlefield(BEARS)
      .battlefield(SPIDER)
      .battlefield(SOL_RING)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  /** Seat 0 activates the draw ability ("{2}, {T}, Sacrifice another artifact or creature") with the sacrifice of `fodder`. */
  const sacrifice = (g: ReturnType<typeof table>, fodder: string) => {
    g.act(0).activate(BAG.name, { ability: 1 });
    if (g.state.pending?.kind === 'choosePermanent') g.act(0).choosePermanents(fodder);
    g.act(0).payAuto();
    if (g.state.pending?.kind === 'choosePermanent') g.act(0).choosePermanents(fodder);
    g.passAll();
  };

  test('a creature sacrificed to the second ability is exiled, not put into the graveyard', () => {
    const g = table();
    sacrifice(g, BEARS);
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    g.expect.noObject(BEARS, { zone: 'graveyard' });
  });

  test('an artifact is exiled too', () => {
    const g = table();
    sacrifice(g, SOL_RING);
    g.expect.zone(SOL_RING, 'exile', { seat: 0 });
  });

  test('the roll returns up to X of the cards exiled with it, each to its owner hand, and the Bag is sacrificed', () => {
    for (let seed = 1; seed <= 8; seed += 1) {
      const g = table(seed);
      sacrifice(g, BEARS);
      g.advanceTo('precombatMain', { turn: 6 });
      sacrifice(g, SPIDER);
      g.advanceTo('precombatMain', { turn: 9 });
      sacrifice(g, SOL_RING);
      g.advanceTo('precombatMain', { turn: 12 });
      g.act(0).activate(BAG.name, { ability: 2 });
      g.act(0).payAuto();
      g.passAll();
      const roll = g.events.find((e) => e.kind === 'dieRolled');
      if (roll?.kind !== 'dieRolled') throw new Error('no roll');
      expect(roll.sides).toBe(10);
      const decision = g.state.pending;
      if (decision?.kind !== 'chooseCards')
        throw new Error(`expected a choice, got ${decision?.kind}`);
      // Three cards are exiled with the Bag; at most X of them can be chosen, and each may be declined.
      expect(decision.legal).toHaveLength(3);
      const take = Math.min(roll.result, 3);
      const all = [BEARS, SPIDER, SOL_RING];
      g.act(0).chooseCards(
        ...all.slice(0, take).map((name) => ({ name, zone: 'exile' as const, seat: 0 as const })),
      );
      g.passAll();
      // The Bag was sacrificed as its cost; the chosen cards are in the hand of their owner, the others stay exiled.
      g.expect.zone(BAG.name, 'graveyard', { seat: 0 });
      for (const name of all.slice(0, take)) g.expect.zone(name, 'hand', { seat: 0 });
      for (const name of all.slice(take)) g.expect.zone(name, 'exile', { seat: 0 });
    }
    // Eight seeds, twelve turns each: about 5 s on a loaded runner, so the default 5 s timeout is too tight.
  }, 60_000);
});

describe('Fevered Suspicion', () => {
  test('is valid', () => {
    expect(validateCard(FEVERED)).toEqual([]);
  });

  const SWAMPS = Array.from({ length: 7 }, () => 'Swamp');
  /** Seat 0 holds the sorcery and 8 lands; the libraries of seats 1 and 2 (top first) are given. */
  const table = (one: readonly string[], two: readonly string[]) =>
    scenario({ seats: 3 })
      .define(FEVERED)
      .seat(0)
      .library(...FILLER)
      .hand(FEVERED.name)
      .battlefield(...SWAMPS, 'Mountain')
      .seat(1)
      .library(...one, ...FILLER)
      .seat(2)
      .library(...two, ...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  const cast = (g: ReturnType<typeof table>) => {
    g.act(0).cast(FEVERED.name, { pay: true });
    g.passAll();
  };

  test('each opponent exiles down to a nonland card; any number of them are cast, one at a time, the lands stay exiled', () => {
    const g = table(['Forest', BEARS, 'Island'], ['Island', 'Island', SPIDER]);
    cast(g);
    g.expect.zone('Forest', 'exile', { seat: 1 });
    g.expect.zone(BEARS, 'exile', { seat: 1 });
    g.expect.zone('Island', 'exile', { seat: 2, count: 2 });
    g.expect.zone(SPIDER, 'exile', { seat: 2 });
    // The cards past the nonland card are not exiled.
    g.expect.zone('Island', 'library', { seat: 1, count: 1 });
    const first = g.state.pending;
    if (first?.kind !== 'chooseCards') throw new Error(`expected a choice, got ${first?.kind}`);
    // Only the two nonland cards are offered: the lands exiled before them are not.
    expect(first.legal.slice().sort()).toEqual([g.id(BEARS), g.id(SPIDER)].sort());
    g.act(0).chooseCards({ name: BEARS, zone: 'exile', seat: 1 });
    // Asked again among the cards still there: the Spider, and it may be cast too.
    const second = g.state.pending;
    if (second?.kind !== 'chooseCards') throw new Error(`expected a choice, got ${second?.kind}`);
    expect(second.legal).toEqual([g.id(SPIDER)]);
    g.act(0).chooseCards({ name: SPIDER, zone: 'exile', seat: 2 });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(SPIDER, 'battlefield', { seat: 0 });
    g.expect.zone('Forest', 'exile', { seat: 1 });
  });

  test('the player may stop: the cards not cast stay in exile', () => {
    const g = table([BEARS], [SPIDER]);
    cast(g);
    g.act(0).chooseCards({ name: BEARS, zone: 'exile', seat: 1 });
    g.act(0).chooseCards();
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(SPIDER, 'exile', { seat: 2 });
  });

  test('Rebound: the sorcery is exiled as it resolves, to be cast again at the next upkeep', () => {
    const g = table([BEARS], [SPIDER]);
    cast(g);
    g.act(0).chooseCards();
    g.passAll();
    g.expect.zone(FEVERED.name, 'exile', { seat: 0 });
  });
});
