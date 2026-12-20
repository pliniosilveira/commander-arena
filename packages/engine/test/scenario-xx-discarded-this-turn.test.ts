// "If a player discarded a card this turn" (The Raven Man) and "if an opponent discarded a card this turn" (Tinybones, Trinket Thief) as the intervening "if" of an end step trigger:
// the condition `aPlayerDiscardedThisTurn` (CR 701.9, 603.4, 102.2). The cards are SYNTHETIC (src/cards/fixtures/synthetic-discarded-this-turn.ts). Pins: any player's discard counts,
// the controller's own included, for "a player" (Scryfall ruling of 2022-09-09 on The Raven Man); only another player's for "an opponent", with 3 seats any one opponent is enough;
// the ability resolves once however many cards were discarded (ruling of 2020-06-23 on Tinybones); the record goes with the turn (CR 500.5, 514.2).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

const WATCHER = 'SYNTHETIC Discard Sentry';
const OPP_WATCHER = 'SYNTHETIC Opponent Discard Watcher';
const STRIP = 'SYNTHETIC Mind Strip';
const LIBRARY = Array.from({ length: 20 }, () => 'Island');

test('the cards are valid', () => {
  expect(validateCard(syntheticCard(WATCHER))).toEqual([]);
  expect(validateCard(syntheticCard(OPP_WATCHER))).toEqual([]);
});

/** Seat 0 casts the discard spell at `victim`, who discards `card` (chosen when their hand holds more than one card; a hand of one is discarded with no choice). */
function strip(g: ScenarioGame, victim: number, card?: string): void {
  g.act(0).cast(`${STRIP}[0]`, { targets: [{ player: victim }], pay: true });
  g.passAll();
  if (card !== undefined) g.act(victim).chooseCards(card);
}

describe('"if a player discarded a card this turn"', () => {
  const build = (watcher: string) =>
    scenario({ seats: 3 })
      .seat(0)
      .library(...LIBRARY)
      .hand(STRIP, STRIP, 'Plains')
      .battlefield(watcher, 'Swamp', 'Swamp')
      .seat(1)
      .library(...LIBRARY)
      .hand('Mountain')
      .seat(2)
      .library(...LIBRARY)
      .hand('Forest')
      .at('precombatMain', { active: 0 })
      .build();

  test('no discard: the ability does not trigger', () => {
    const g = build(WATCHER);
    g.advanceTo('end');
    g.passAll();
    g.expect.life(0, 40);
  });

  test("the controller's own discard counts", () => {
    const g = build(WATCHER);
    strip(g, 0, 'Plains');
    g.advanceTo('end');
    g.passAll();
    g.expect.life(0, 42);
  });

  test("an opponent's discard counts, and two discards resolve it once", () => {
    const g = build(WATCHER);
    strip(g, 1);
    strip(g, 2);
    g.advanceTo('end');
    g.passAll();
    g.expect.life(0, 42);
  });

  test('the discard of an earlier turn is forgotten', () => {
    const g = build(WATCHER);
    strip(g, 1);
    g.advanceTo('end');
    g.passAll();
    g.expect.life(0, 42);
    g.advanceTo('end', { turn: 'next' });
    g.passAll();
    g.expect.life(0, 42);
  });
});

describe('"if an opponent discarded a card this turn"', () => {
  const build = () =>
    scenario({ seats: 3 })
      .seat(0)
      .library(...LIBRARY)
      .hand(STRIP, STRIP, 'Plains')
      .battlefield(OPP_WATCHER, 'Swamp', 'Swamp')
      .seat(1)
      .library(...LIBRARY)
      .hand('Mountain')
      .seat(2)
      .library(...LIBRARY)
      .hand('Forest')
      .at('precombatMain', { active: 0 })
      .build();

  test("the controller's own discard does not count", () => {
    const g = build();
    strip(g, 0, 'Plains');
    g.advanceTo('end');
    g.passAll();
    g.expect.handSize(0, 1);
    g.expect.life(0, 40);
  });

  test('any one of two opponents is enough', () => {
    const g = build();
    strip(g, 2);
    g.advanceTo('end');
    g.passAll();
    g.expect.handSize(0, 3);
    g.expect.life(0, 39);
  });

  test('two opponents discarding draw one card and lose 1 life once', () => {
    const g = build();
    strip(g, 1);
    strip(g, 2);
    g.advanceTo('end');
    g.passAll();
    g.expect.handSize(0, 2);
    g.expect.life(0, 39);
  });
});
