// "Whenever a player casts a spell, that player flips a coin. If they lose the flip, counter that spell." (Planar Chaos): the player who cast the spell, not the controller of
// the enchantment, makes the call, flips, and wins or loses the flip. The card is SYNTHETIC (src/cards/fixtures/synthetic-coin.ts).
// Pins: CR 705.2 (only the player who flips wins or loses; the call is theirs), CR 603.2 (a trigger for a spell cast by any player), CR 701.6 (counter).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const WARDEN = 'SYNTHETIC Coin Warden';
const BOLT = 'Lightning Bolt';
const PLAINS = Array.from({ length: 8 }, () => 'Plains');

describe('the card is valid', () => {
  test(WARDEN, () => {
    expect(validateCard(syntheticCard(WARDEN))).toEqual([]);
  });
});

/** Seat 1 casts a Bolt at seat 0 with the Warden of seat 0 in play and calls `call`; the life of seat 0 afterwards. */
function opponentCasts(seed: number, call: 'Heads' | 'Tails') {
  const g = scenario()
    .seed(seed)
    .seat(0)
    .life(20)
    .library(...PLAINS)
    .battlefield(WARDEN)
    .seat(1)
    .life(20)
    .library(...PLAINS)
    .hand(BOLT)
    .battlefield('Mountain')
    .at('precombatMain', { active: 1 })
    .build();
  g.act(1).cast(BOLT, { targets: [{ player: 0 }], pay: true });
  g.passAll();
  // The trigger resolves: the player who cast the spell is asked for the call, not the controller of the enchantment.
  const d = g.state.pending;
  if (d?.kind !== 'chooseOption') throw new Error(`expected the call, got ${d?.kind}`);
  expect(d.seat).toBe(1);
  g.act(1).chooseOption(call);
  g.passAll();
  g.expect.invariants();
  return g.state.seats[0]?.life ?? Number.NaN;
}

describe('that player flips (CR 705.2)', () => {
  test('a won flip lets the spell resolve, a lost one counters it: the two calls differ', () => {
    for (let seed = 1; seed <= 8; seed += 1) {
      // The same coin: exactly one call wins; the Bolt resolves (17) when it is won and is countered (20) when it is lost.
      expect([opponentCasts(seed, 'Heads'), opponentCasts(seed, 'Tails')].sort()).toEqual([17, 20]);
    }
  });
});

const REWINDER = 'SYNTHETIC Coin Rewinder';

/** Seat 0 controls the Rewinder, casts a Bolt at seat 1 and calls `call`; the life of seat 1 and whether the Bolt is in the hand of seat 0 afterwards. */
function rewind(seed: number, call: 'Heads' | 'Tails') {
  const g = scenario()
    .seed(seed)
    .seat(0)
    .life(20)
    .library(...PLAINS)
    .hand(BOLT)
    .battlefield(REWINDER, 'Mountain', 'Mountain')
    .seat(1)
    .life(20)
    .library(...PLAINS)
    .at('precombatMain', { active: 0 })
    .build();
  g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
  g.passAll();
  const d = g.state.pending;
  if (d?.kind !== 'chooseOption') throw new Error(`expected the call, got ${d?.kind}`);
  g.act(0).chooseOption(call);
  g.passAll();
  g.expect.invariants();
  let inHand = true;
  try {
    g.expect.zone(BOLT, 'hand');
  } catch {
    inHand = false;
  }
  return { life: g.state.seats[1]?.life ?? Number.NaN, inHand };
}

describe("return that spell to its owner's hand (CR 400.3)", () => {
  test('the card is valid', () => {
    expect(validateCard(syntheticCard(REWINDER))).toEqual([]);
  });

  test('a lost flip puts the Bolt back in the hand and nothing is dealt; a won flip copies it: 6 damage', () => {
    for (let seed = 1; seed <= 8; seed += 1) {
      const results = [rewind(seed, 'Heads'), rewind(seed, 'Tails')];
      const lost = results.find((r) => r.inHand);
      const won = results.find((r) => !r.inHand);
      expect(lost).toEqual({ life: 20, inHand: true });
      expect(won).toEqual({ life: 14, inHand: false });
    }
  });
});
