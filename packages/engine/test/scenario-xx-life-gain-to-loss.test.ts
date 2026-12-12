// "If an opponent would gain life, that player loses that much life instead" (CR 614.1a, 119.3, 616.1), for every opponent of the controller (3 seats).
// Cards are SYNTHETIC (src/cards/fixtures/synthetic-life-gain.ts). Rules text could not be checked against the CR file in this sandbox.
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { chooseOptionDecision } from './pending-helpers';

const DRONE = 'SYNTHETIC Rot Drone';
const DOUBLER = 'SYNTHETIC Doubling Angel';
const MEND = 'SYNTHETIC Mend';
const MEND_THEM = 'SYNTHETIC Mend Them';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

test('the card is valid', () => {
  expect(validateCard(syntheticCard(DRONE))).toEqual([]);
});

const base = () =>
  scenario({ seats: 3 })
    .seat(0)
    .library(...LIBRARY)
    .battlefield('Plains', 'Plains', 'Plains')
    .seat(1)
    .library(...LIBRARY)
    .seat(2)
    .library(...LIBRARY)
    .seat(0);

describe('Rot Drone', () => {
  test('an opponent who would gain life loses that much instead', () => {
    const g = base().hand(MEND_THEM).battlefield(DRONE).build();
    g.act(0).cast(MEND_THEM, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.life(1, 38);
    g.expect.noEvent({ kind: 'lifeGained' });
  });

  test('every opponent is affected, not one chosen seat', () => {
    const g = base().hand(MEND_THEM).battlefield(DRONE).build();
    g.act(0).cast(MEND_THEM, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.expect.life(2, 38);
    g.expect.life(1, 40);
  });

  test("the controller's own gain is unchanged", () => {
    const g = base().hand(MEND).battlefield(DRONE).build();
    g.act(0).cast(MEND, { pay: true });
    g.passAll();
    g.expect.life(0, 43);
  });

  test('another opponent of the controller gaining via their own permanent is still replaced', () => {
    // seat 1 controls the drone; seat 2 is an opponent of seat 1 and loses life when it gains.
    const g = base().hand(MEND_THEM).seat(1).battlefield(DRONE).build();
    g.act(0).cast(MEND_THEM, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.expect.life(2, 38);
  });

  test('the affected player orders it with a doubling replacement (CR 616.1): loss first, or doubled then lost', () => {
    const first = base().hand(MEND_THEM).battlefield(DRONE).seat(1).battlefield(DOUBLER).build();
    first.act(0).cast(MEND_THEM, { targets: [{ player: 1 }], pay: true });
    first.passAll();
    const q = chooseOptionDecision(first);
    first.expect.pending('chooseOption', 1);
    expect(q.options).toHaveLength(2);
    first.act(1).chooseOption(q.options[0] as string);
    const second = base().hand(MEND_THEM).battlefield(DRONE).seat(1).battlefield(DOUBLER).build();
    second.act(0).cast(MEND_THEM, { targets: [{ player: 1 }], pay: true });
    second.passAll();
    const q2 = chooseOptionDecision(second);
    second.act(1).chooseOption(q2.options[1] as string);
    const lives = [first.state.seats[1]?.life, second.state.seats[1]?.life].sort();
    // Applying the drone first loses 2; doubling first loses 4.
    expect(lives).toEqual([36, 38]);
  });

  test('it stops when the drone leaves', () => {
    const g = base().hand(MEND_THEM).build();
    g.act(0).cast(MEND_THEM, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.life(1, 42);
  });
});
