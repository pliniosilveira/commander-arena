// "~ gets +1/+1 for each experience counter you have." (`experienceCounters` as a static ability's +N/+N, the `StaticPtAmount` of that name). Pins: CR 122.1 (experience counters are on a
// player and stay for the rest of the game), CR 613.4c (a static +N/+N is worked out each time the characteristics are, so it follows each change), CR 611.3a (a static ability's effect is
// not locked in). The count is the controller's own, however many opponents there are. The card is SYNTHETIC.
import { describe, expect, test } from 'vitest';
import type { Ability } from '../src/ast/types';
import { singleFace } from '../src/cards/fixtures/helpers';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const bonus = (amount: unknown): Ability =>
  ({
    kind: 'static',
    static: { kind: 'modifyPt', subject: { kind: 'this' }, power: amount, toughness: amount },
  }) as Ability;

const pumped = (amount: unknown, name = 'SYNTHETIC Experienced Pumper') =>
  singleFace({
    name,
    manaCost: ['2'],
    types: ['creature'],
    colors: [],
    colorIdentity: [],
    power: 2,
    toughness: 2,
    oracleText: 'SYNTHETIC',
    abilities: [bonus(amount)],
  });

const PUMPER = pumped({ kind: 'experienceCounters' });
const DOUBLE = pumped({ kind: 'experienceCounters', factor: 2 }, 'SYNTHETIC Double Pumper');
const LIBRARY = Array.from({ length: 10 }, () => 'Island');

describe('validation', () => {
  test('plain, with or without a factor', () => {
    expect(validateCard(PUMPER)).toEqual([]);
    expect(validateCard(DOUBLE)).toEqual([]);
    expect(validateCard(pumped({ kind: 'experienceCounters', factor: -1 }))).toEqual([]);
  });

  test('a factor of 0 or a fraction is refused', () => {
    for (const factor of [0, 1.5]) {
      expect(validateCard(pumped({ kind: 'experienceCounters', factor })).length).toBeGreaterThan(
        0,
      );
    }
  });

  test('a characteristic-defining ability counts them, with no factor', () => {
    const cda = (amount: unknown) =>
      singleFace({
        name: 'SYNTHETIC Experienced Definer',
        manaCost: ['2'],
        types: ['creature'],
        colors: [],
        colorIdentity: [],
        power: '*',
        toughness: '*',
        oracleText: 'SYNTHETIC',
        abilities: [
          {
            kind: 'static',
            static: { kind: 'characteristicPt', power: amount, toughness: amount },
          },
        ] as unknown as readonly Ability[],
      });
    expect(validateCard(cda({ kind: 'experienceCounters' }))).toEqual([]);
    expect(validateCard(cda({ kind: 'experienceCounters', factor: 2 })).length).toBeGreaterThan(0);
  });
});

describe('the bonus follows the experience counters of the controller (CR 122.1, 613.4c)', () => {
  const board = (mine: number, theirs: number, seats = 3) => {
    let b = scenario({ seats })
      .define(PUMPER)
      .define(DOUBLE)
      .seat(0)
      .experience(mine)
      .library(...LIBRARY)
      .battlefield(PUMPER.name)
      .battlefield(DOUBLE.name);
    for (let seat = 1; seat < seats; seat++) {
      b = b
        .seat(seat as 1 | 2)
        .experience(theirs)
        .library(...LIBRARY);
    }
    return b.at('precombatMain', { active: 0 }).build();
  };

  test('no counters: the printed 2/2', () => {
    const g = board(0, 0);
    g.expect.pt(PUMPER.name, 2, 2);
    g.expect.pt(DOUBLE.name, 2, 2);
  });

  test('each counter of the controller adds one, or the factor', () => {
    const g = board(3, 0);
    g.expect.pt(PUMPER.name, 5, 5);
    g.expect.pt(DOUBLE.name, 8, 8);
  });

  test('the experience counters of the opponents do not count, in a game of three or four seats', () => {
    for (const seats of [2, 3, 4]) {
      const g = board(1, 5, seats);
      g.expect.pt(PUMPER.name, 3, 3);
    }
  });
});
