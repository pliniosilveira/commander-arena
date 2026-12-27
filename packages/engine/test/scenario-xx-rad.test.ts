// Rad counters (CR 728, 122.1i): a kind of counter a player can have, with an inherent triggered ability that has no source and is controlled by the active player: "At the
// beginning of each player's precombat main phase, if that player has one or more rad counters, that player mills a number of cards equal to the number of rad counters they
// have. For each nonland card milled this way, that player loses 1 life and removes one rad counter from themselves." (`gainRad`, `removeAllRadCounters`, `resolveRadiation`).
// Pins: CR 122.1i (the trigger belongs to counters on a player), 728.1 (mill all at once, then 1 life and 1 counter per nonland card, lands cost nothing), 603.4 (the intervening
// "if"), 603.3 (the ability uses the stack), 701.17a (milling fewer cards than the counters when the library is short), 701.34a (proliferate), 122.1 (doubling, removing all).
// Works at a table of three and four players: each player with rad counters triggers it on their own turn only. Cards are SYNTHETIC (src/cards/fixtures/synthetic-rad.ts).
import { describe, expect, test } from 'vitest';
import { getView, isFeatureSupported, syntheticCard, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

const DOSE = 'SYNTHETIC Rad Dose'; // target player gets three rad counters
const WASH = 'SYNTHETIC Rad Wash'; // target player loses all rad counters
const DOUBLER = 'SYNTHETIC Rad Doubler';
const NONLAND = 'SYNTHETIC Rad Filler'; // an artifact card
const LAND = 'Plains';
const FILLER = Array.from({ length: 10 }, () => LAND);

type Builder = ReturnType<typeof scenario>;

const rad = (g: ScenarioGame, seat: 0 | 1 | 2 | 3): number | undefined =>
  getView(g.state, seat).seats[seat]?.rad;
const life = (g: ScenarioGame, seat: 0 | 1 | 2 | 3): number => g.state.seats[seat]?.life ?? 0;

describe('the cards are valid', () => {
  test.each([DOSE, WASH, DOUBLER])('%s', (name) => {
    expect(validateCard(syntheticCard(name))).toEqual([]);
  });
  test('the effects are supported features', () => {
    expect(isFeatureSupported('effect:gainRad')).toBe(true);
    expect(isFeatureSupported('effect:removeAllRadCounters')).toBe(true);
    expect(isFeatureSupported('effect:resolveRadiation')).toBe(true);
  });
});

/**
 * `seats` players at 20 life. `build` describes them (a library is top first); every library then gets `FILLER` lands under what `build` put there, so nobody runs dry unless the
 * test passes `short`. The active player draws the top card of their library before the precombat main phase begins (CR 504.1), so a test lists that card first.
 */
function table(seats: 2 | 3 | 4, build: (b: Builder) => Builder, short = false): Builder {
  let b = scenario({ seats });
  for (let seat = 0; seat < seats; seat += 1) b = b.seat(seat).life(20);
  b = build(b);
  if (!short) for (let seat = 0; seat < seats; seat += 1) b = b.seat(seat).library(...FILLER);
  return b;
}

describe('the inherent ability (CR 728.1)', () => {
  test('a player has no rad counters until they get some', () => {
    const g = table(2, (b) => b)
      .at('precombatMain')
      .build();
    expect(rad(g, 0)).toBeUndefined();
  });

  test('mills as many cards as the counters, all at once; each nonland card costs 1 life and 1 counter, a land nothing (CR 728.1)', () => {
    // The draw step takes the first card; the three after it are milled.
    const g = table(2, (b) => b.seat(0).rad(3).library(LAND, NONLAND, LAND, NONLAND, LAND, LAND))
      .at('upkeep')
      .build();
    g.advanceTo('precombatMain');
    g.passAll();
    const events = g.eventsSince(0);
    const milled = events.flatMap((e) => (e.kind === 'milled' ? [e] : []));
    // One event: the cards are milled all at once (CR 728.1).
    expect(milled).toHaveLength(1);
    expect(milled[0]?.objects).toHaveLength(3);
    expect(life(g, 0)).toBe(18);
    expect(rad(g, 0)).toBe(1);
    expect(events.filter((e) => e.kind === 'radChanged')).toEqual([
      { kind: 'radChanged', seat: 0, from: 3, to: 1 },
    ]);
  });

  test('only lands: nothing is lost and the counters stay', () => {
    const g = table(2, (b) => b.seat(0).rad(2).library(LAND, LAND, LAND, LAND))
      .at('upkeep')
      .build();
    g.advanceTo('precombatMain');
    g.passAll();
    expect(g.state.seats[0]?.graveyard.length).toBe(2);
    expect(life(g, 0)).toBe(20);
    expect(rad(g, 0)).toBe(2);
  });

  test('fewer cards in the library than counters: mills as many as it can, and counts only those', () => {
    const g = table(2, (b) => b.seat(0).rad(5).library(LAND, NONLAND, NONLAND), true)
      .at('upkeep')
      .build();
    g.advanceTo('precombatMain');
    g.passAll();
    expect(g.state.seats[0]?.library.length).toBe(0);
    expect(life(g, 0)).toBe(18);
    expect(rad(g, 0)).toBe(3);
  });

  test('a player with no rad counters triggers nothing', () => {
    const g = table(2, (b) => b.seat(0).library(NONLAND, NONLAND, NONLAND))
      .at('upkeep')
      .build();
    g.advanceTo('precombatMain');
    g.expect.stack([]);
  });

  test('counters stay through the turn: only the owner of the phase triggers it', () => {
    const g = table(2, (b) => b.seat(1).rad(2).library(NONLAND, NONLAND, NONLAND, NONLAND))
      .at('upkeep')
      .build();
    g.advanceTo('precombatMain');
    // Seat 0's phase: seat 1 has counters, but nothing happens.
    g.expect.stack([]);
    expect(rad(g, 1)).toBe(2);
    expect(g.state.seats[1]?.library.length).toBe(14);
  });
});

describe('three and four players', () => {
  test.each([3, 4] as const)(
    '%i seats: each player with counters triggers it on their own turn only',
    (seats) => {
      const g = table(seats, (b) =>
        b
          .seat(0)
          .rad(1)
          .library(LAND, NONLAND, NONLAND)
          .seat(1)
          .rad(2)
          .library(LAND, NONLAND, NONLAND, NONLAND)
          .seat(2)
          .rad(1)
          .library(LAND, NONLAND, NONLAND, NONLAND),
      )
        .at('upkeep', { active: 1 })
        .build();
      g.advanceTo('precombatMain');
      // Seat 1's phase: only seat 1's ability, one trigger, controlled by the active player.
      g.expect.stack(['Rad counters (ability)']);
      g.passAll();
      expect(life(g, 1)).toBe(18);
      expect(rad(g, 1)).toBe(0);
      // Seats 0 and 2 are untouched.
      expect(rad(g, 0)).toBe(1);
      expect(rad(g, 2)).toBe(1);
      expect(life(g, 0)).toBe(20);
      expect(life(g, 2)).toBe(20);
      expect(g.state.seats[0]?.library.length).toBe(13);
      expect(g.state.seats[2]?.library.length).toBe(14);
    },
  );

  test('the next player with counters triggers on their turn, and a player without none does not', () => {
    const g = table(3, (b) =>
      b
        .seat(0)
        .rad(1)
        .library(NONLAND, NONLAND, NONLAND)
        .seat(2)
        .rad(2)
        .library(LAND, NONLAND, NONLAND, NONLAND),
    )
      .at('upkeep', { active: 1 })
      .build();
    g.advanceTo('precombatMain');
    g.expect.stack([]);
    g.advanceTo('precombatMain', { turn: 'next' });
    // Seat 2's turn follows seat 1's.
    g.expect.stack(['Rad counters (ability)']);
    g.passAll();
    expect(life(g, 2)).toBe(18);
    expect(rad(g, 2)).toBe(0);
    expect(life(g, 0)).toBe(20);
  });
});

describe('giving and taking away rad counters', () => {
  const play = (g: ScenarioGame, card: string, target: 0 | 1 | 2) => {
    g.act(0).cast(card, { pay: true, targets: [{ player: target }] });
    g.passAll();
  };

  test('"Target player gets three rad counters": any player, one event, counters kept', () => {
    const g = table(3, (b) => b.seat(0).hand(DOSE).battlefield('Plains', { count: 2 }))
      .at('precombatMain')
      .build();
    play(g, DOSE, 2);
    expect(rad(g, 2)).toBe(3);
    expect(rad(g, 0)).toBeUndefined();
    expect(g.eventsSince(0).filter((e) => e.kind === 'radChanged')).toEqual([
      { kind: 'radChanged', seat: 2, from: 0, to: 3, by: 0 },
    ]);
  });

  test('"Target player loses all rad counters": another player in a three-player game, and the counters count as removed', () => {
    const g = table(3, (b) =>
      b.seat(1).rad(4).seat(0).hand(WASH).battlefield('Plains', { count: 2 }),
    )
      .at('precombatMain')
      .build();
    play(g, WASH, 1);
    expect(rad(g, 1)).toBe(0);
    expect(g.eventsSince(0).filter((e) => e.kind === 'radChanged')).toEqual([
      { kind: 'radChanged', seat: 1, from: 4, to: 0 },
    ]);
  });

  test('a player with none has nothing to lose: no event', () => {
    const g = table(2, (b) => b.seat(0).hand(WASH).battlefield('Plains', { count: 2 }))
      .at('precombatMain')
      .build();
    play(g, WASH, 1);
    expect(g.eventsSince(0).filter((e) => e.kind === 'radChanged')).toEqual([]);
  });

  test("doubling a player's counters doubles rad counters too", () => {
    const g = table(2, (b) => b.seat(0).rad(2).hand(DOUBLER).battlefield('Plains', { count: 2 }))
      .at('precombatMain')
      .build();
    g.act(0).cast(DOUBLER, { pay: true });
    g.passAll();
    expect(rad(g, 0)).toBe(4);
  });
});

describe('proliferate (CR 701.34a)', () => {
  test('a player with rad counters is offered, and gets one more rad counter and no other kind', () => {
    const g = table(3, (b) =>
      b.seat(2).rad(2).seat(0).hand('SYNTHETIC Spreading Growth').battlefield('Forest', 'Mountain'),
    )
      .at('precombatMain')
      .build();
    g.act(0).cast('SYNTHETIC Spreading Growth', { pay: true });
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'choosePermanent') throw new Error(`expected choosePermanent, got ${d?.kind}`);
    expect(d.purpose).toBe('proliferate');
    expect(d.players).toEqual([2]);
    g.choose({ kind: 'choosePermanents', objects: [], players: [2] });
    expect(rad(g, 2)).toBe(3);
    expect(g.state.seats[2]?.poison).toBe(0);
    expect(g.eventsSince(0).filter((e) => e.kind === 'radChanged')).toEqual([
      { kind: 'radChanged', seat: 2, from: 2, to: 3, by: 0 },
    ]);
  });
});
