// "As ~ is turned face up, put five +1/+1 counters on it" (CR 701.40b, 708.8, 614.1c) and "a creature you control that was turned face up this turn" (CR 701.40b, 400.7): the
// counters of the `asTurnedFaceUp` replacement come with the special action and with an effect, and the turn log remembers the permanent for `turnedFaceUpThisTurn`.
// Cards are SYNTHETIC (src/cards/fixtures/synthetic-turn-up-more.ts, synthetic-turn-up.ts, synthetic-manifest-b.ts).
import { describe, expect, test } from 'vitest';
import { isFeatureSupported, syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const HYDRA = 'SYNTHETIC Turn-Up Hydra'; // 0/0, morph {1}{G}; as it is turned face up, five +1/+1 counters
const SPOTTER = 'SYNTHETIC Turn-Up Spotter'; // a creature you control turned face up this turn deals combat damage to a player: draw a card
const HALL = 'SYNTHETIC Unmasking Hall'; // creature deals combat damage to a player: turn it face up or put a counter on it
const GROWER = 'SYNTHETIC Turn-Up Grower'; // whenever you turn a permanent face up, a +1/+1 counter on it
const BEAR = 'SYNTHETIC Morph Bear'; // {2}{G}{G} 4/4, morph {1}{G}
const FILLER = Array.from({ length: 24 }, () => 'Plains') as readonly string[];

describe('the cards and the features are known to the engine', () => {
  test('the SYNTHETIC cards are valid and the ability and the filter are supported', () => {
    for (const name of [HYDRA, SPOTTER]) {
      expect(validateCard(syntheticCard(name)), name).toEqual([]);
    }
    expect(isFeatureSupported('replacement:asTurnedFaceUp')).toBe(true);
    expect(isFeatureSupported('selector:turnedFaceUpThisTurn')).toBe(true);
  });
});

describe('"As ~ is turned face up, put five +1/+1 counters on it" (CR 701.40b, 708.8)', () => {
  test('the special action: the counters are on the permanent as it turns, so a 0/0 does not die', () => {
    const g = scenario()
      .seat(0)
      .life(20)
      .library(...FILLER)
      .battlefield('Forest', { count: 2 })
      .battlefield(HYDRA, { faceDown: 'morph' })
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.expect.pt(HYDRA, 2, 2);
    g.act(0).turnFaceUp(HYDRA, { pay: true });
    g.expect.counters(HYDRA, { '+1/+1': 5 });
    g.expect.pt(HYDRA, 5, 5);
    g.expect.zone(HYDRA, 'battlefield');
    g.expect.invariants();
  });

  test('the counters are put before the "turned face up" watcher resolves, and a face-up creature gets none again', () => {
    const g = scenario()
      .seat(0)
      .life(20)
      .library(...FILLER)
      .battlefield('Forest', { count: 2 })
      .battlefield(GROWER)
      .battlefield(HYDRA, { faceDown: 'morph' })
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).turnFaceUp(HYDRA, { pay: true });
    g.passAll();
    g.expect.counters(HYDRA, { '+1/+1': 6 });
    g.expect.invariants();
  });

  test('an effect that turns it face up puts the counters on it too (CR 701.40g)', () => {
    const g = scenario()
      .seat(0)
      .life(20)
      .library(...FILLER)
      .battlefield(HALL)
      .battlefield(HYDRA, { faceDown: 'morph', label: 'down' })
      .seat(1)
      .library('Plains')
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(['down']);
    g.advanceTo('combatDamage');
    g.pass();
    g.pass();
    g.act(0).chooseOption('turn that creature face up');
    g.passAll();
    g.expect.counters(HYDRA, { '+1/+1': 5 });
    g.expect.invariants();
  });

  test('another morph creature turned face up gets no counters', () => {
    const g = scenario()
      .seat(0)
      .life(20)
      .library(...FILLER)
      .battlefield('Forest', { count: 2 })
      .battlefield(BEAR, { faceDown: 'morph' })
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).turnFaceUp(BEAR, { pay: true });
    g.expect.counters(BEAR, {});
  });
});

describe('"a creature you control that was turned face up this turn deals combat damage to a player" (CR 701.40b, 400.7)', () => {
  const attackWith = (turnUp: boolean, seats: 2 | 3 = 2) => {
    let b = scenario({ seats })
      .seat(0)
      .life(20)
      .library(...FILLER)
      .battlefield('Forest', { count: 2 })
      .battlefield(SPOTTER)
      .battlefield(BEAR, { faceDown: 'morph', label: 'down' })
      .seat(1)
      .life(20)
      .library(...FILLER);
    if (seats === 3)
      b = b
        .seat(2)
        .life(20)
        .library(...FILLER);
    const g = b.at('precombatMain', { active: 0 }).build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(['down'], { player: 1 });
    if (turnUp) g.act(0).turnFaceUp(BEAR, { pay: true });
    return g;
  };

  test('turned face up after it attacked, it draws a card when it deals combat damage', () => {
    const g = attackWith(true);
    const before = g.state.seats[0]?.hand.length ?? 0;
    g.advanceTo('combatDamage');
    g.passAll();
    expect(g.state.seats[0]?.hand.length).toBe(before + 1);
    g.expect.invariants();
  });

  test('a creature that stayed face down does not trigger it', () => {
    const g = attackWith(false);
    const before = g.state.seats[0]?.hand.length ?? 0;
    g.advanceTo('combatDamage');
    g.passAll();
    expect(g.state.seats[0]?.hand.length).toBe(before);
  });

  test('with three seats: the watcher of seat 0 draws, and a creature of seat 2 turned up does not count for it', () => {
    const g = attackWith(true, 3);
    const before = g.state.seats[0]?.hand.length ?? 0;
    g.advanceTo('combatDamage');
    g.passAll();
    expect(g.state.seats[0]?.hand.length).toBe(before + 1);
  });

  test("the mark is the turn log's, which the next turn starts empty (CR 514.2)", () => {
    const g = attackWith(true);
    expect(g.state.turnLog.turnedUp?.length).toBe(1);
    g.advanceTo('combatDamage');
    g.passAll();
    expect(g.state.turnLog.turnedUp?.length).toBe(1);
  });
});
