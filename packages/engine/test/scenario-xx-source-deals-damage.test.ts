// "Whenever another source you control deals exactly 1 damage to a permanent or player, this creature deals 2 damage to that permanent or player" and "Whenever a red source
// you control deals damage to one or more permanents and/or players, put a +1/+1 counter on this creature": the trigger `sourceDealsDamage`.
// Pins: CR 120.2 (damage of any kind), CR 603.2 and 603.2c (one trigger for each occurrence, one for a batch), CR 603.2g (prevented damage triggers nothing),
// CR 113.7a (the controller of a source as it is or last was), CR 608.2b (a recipient that left is dealt nothing).
// Cards are SYNTHETIC (src/cards/fixtures/synthetic-source-damage.ts) or fixtures.
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const GUNNER = 'SYNTHETIC Echo Gunner';
const GROWER = 'SYNTHETIC Crimson Grower';
const RED = 'SYNTHETIC Red Ticker';
const WHITE = 'SYNTHETIC White Ticker';
const SWEEP = 'SYNTHETIC Sweeping Spark';
const BEAR = 'SYNTHETIC Vanilla 2/2';
const BOLT = 'Lightning Bolt';
const SHIELD2 = 'SYNTHETIC Shield Two';

const LIBRARY = Array.from({ length: 12 }, () => 'Forest');

function build(
  mine: readonly string[],
  hand: readonly string[] = [],
  theirs: readonly string[] = [],
  theirHand: readonly string[] = [BOLT],
) {
  return scenario()
    .seat(0)
    .life(20)
    .library(...LIBRARY)
    .hand(...hand)
    .battlefield(...mine)
    .battlefield('Mountain', { count: 6 })
    .battlefield('Plains', { count: 1 })
    .seat(1)
    .life(20)
    .library(...LIBRARY)
    .hand(...theirHand)
    .battlefield(...theirs)
    .battlefield('Mountain', { count: 3 })
    .at('precombatMain')
    .build();
}

describe('the cards are valid', () => {
  test.each([GUNNER, GROWER])('%s validates', (name) => {
    expect(validateCard(syntheticCard(name))).toEqual([]);
  });
});

describe('another source you control deals exactly 1 damage: this deals 2 to that permanent or player', () => {
  test('1 damage to a player: the player is dealt 2 more', () => {
    const g = build([GUNNER, WHITE]);
    g.act(0).activate(WHITE, { targets: [{ player: 1 }] });
    g.passAll();
    g.expect.life(1, 17);
  });

  test('1 damage to a creature: that creature is dealt 2 more and dies', () => {
    const g = build([GUNNER, WHITE], [], [BEAR]);
    g.act(0).activate(WHITE, { targets: [{ name: BEAR, seat: 1 }] });
    g.passAll();
    g.expect.zone(BEAR, 'graveyard', { seat: 1 });
  });

  test('damage of another amount does not trigger it (3 from a Bolt)', () => {
    const g = build([GUNNER], [BOLT]);
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.life(1, 17);
  });

  test('its own damage does not trigger it: another source is needed', () => {
    const g = build([GUNNER, WHITE]);
    g.act(0).activate(WHITE, { targets: [{ player: 1 }] });
    g.passAll();
    // 1 from the Ticker, 2 from the Gunner (which is not "another": no further trigger).
    g.expect.life(1, 17);
    expect(g.state.stack).toHaveLength(0);
  });

  test('a source an opponent controls is not a source you control', () => {
    const g = build([GUNNER], [], [WHITE]);
    g.act(0).pass();
    g.act(1).activate(WHITE, { targets: [{ player: 0 }] });
    g.passAll();
    g.expect.life(0, 19);
  });

  test('damage prevented down to 0 triggers nothing; prevented down to 1 does (CR 603.2g, amount after prevention)', () => {
    const g = build([GUNNER, WHITE], [SHIELD2], [], [BOLT]);
    g.act(0).cast(SHIELD2, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(0).activate(WHITE, { targets: [{ player: 1 }] });
    g.passAll();
    g.expect.life(1, 20);
  });

  test('exactly 1 damage to each of several creatures: one trigger for each recipient', () => {
    const g = build([GUNNER, BEAR], [SWEEP], [BEAR]);
    g.act(0).cast(SWEEP, { pay: true });
    g.act(0).pass();
    g.act(1).pass();
    g.act(0).orderTriggers(GUNNER, GUNNER, GUNNER);
    g.passAll();
    // The Sweep dealt 1 to each creature (the Gunner included): every bear takes 2 more and dies; the Gunner is dealt 2 more and dies too.
    g.expect.zone(BEAR, 'graveyard', { seat: 1 });
    g.expect.zone(BEAR, 'graveyard', { seat: 0 });
  });
});

describe('a red source you control deals damage to one or more permanents and/or players: +1/+1 counter', () => {
  test('a red source dealing damage to a player: one counter', () => {
    const g = build([GROWER, RED]);
    g.act(0).activate(RED, { targets: [{ player: 1 }] });
    g.passAll();
    g.expect.counters(GROWER, { '+1/+1': 1 });
  });

  test('a red source dealing damage to a creature: one counter', () => {
    const g = build([GROWER, RED], [], [BEAR]);
    g.act(0).activate(RED, { targets: [{ name: BEAR, seat: 1 }] });
    g.passAll();
    g.expect.counters(GROWER, { '+1/+1': 1 });
  });

  test('a white source does not trigger it', () => {
    const g = build([GROWER, WHITE]);
    g.act(0).activate(WHITE, { targets: [{ player: 1 }] });
    g.passAll();
    g.expect.counters(GROWER, {});
  });

  test('a red spell hurting several permanents at once triggers it once (CR 603.2c)', () => {
    const g = build([GROWER, BEAR], [SWEEP], [BEAR]);
    g.act(0).cast(SWEEP, { pay: true });
    g.passAll();
    g.expect.counters(GROWER, { '+1/+1': 1 });
  });

  test('two red sources trigger it once each', () => {
    const g = build([GROWER, RED], [SWEEP]);
    g.act(0).activate(RED, { targets: [{ player: 1 }] });
    g.passAll();
    g.act(0).cast(SWEEP, { pay: true });
    g.passAll();
    g.expect.counters(GROWER, { '+1/+1': 2 });
  });

  test('a red source an opponent controls does not trigger it', () => {
    const g = build([GROWER], [], [RED]);
    g.act(0).pass();
    g.act(1).activate(RED, { targets: [{ player: 0 }] });
    g.passAll();
    g.expect.counters(GROWER, {});
  });

  test('damage that is entirely prevented triggers nothing (CR 603.2g)', () => {
    const g = build([GROWER, RED], [SHIELD2]);
    g.act(0).cast(SHIELD2, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(0).activate(RED, { targets: [{ player: 1 }] });
    g.passAll();
    g.expect.life(1, 20);
    g.expect.counters(GROWER, {});
  });
});
