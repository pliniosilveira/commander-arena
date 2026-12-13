// validateCard for the Tyranid Swarm counters group (SYNTHETIC cards defined here): "distribute X +1/+1 counters among any number of other target creatures" in the enters trigger of the
// permanent itself (the X of the spell it came from, CR 107.3m, 601.2d, 603.3d), and "gets +1/+1 for each +1/+1 counter on it" of the creatures a static ability affects (CR 122.1, 613.4c).
import { describe, expect, test } from 'vitest';
import { isFeatureSupported } from '../src/ast/features';
import type { Ability } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import { singleFace } from '../src/cards/fixtures/helpers';

const issues = (card: ReturnType<typeof singleFace>) =>
  validateCard(card).map((i) => `${i.path}: ${i.message}`);

const creature = (abilities: readonly Ability[], manaCost = ['X', 'G']) =>
  singleFace({
    name: 'SYNTHETIC Test Brood',
    manaCost,
    types: ['creature'],
    subtypes: ['Alien'],
    colors: ['G'],
    colorIdentity: ['G'],
    power: 1,
    toughness: 1,
    oracleText: 'test',
    abilities: [...abilities],
  });

const enters = (what: unknown, total: unknown): Ability =>
  ({
    kind: 'triggered',
    trigger: { kind: 'entersBattlefield', what },
    targets: [
      {
        id: 't1',
        what: {
          kind: 'object',
          filter: { zone: 'battlefield', types: ['creature'], other: true, controller: 'you' },
        },
        divide: { total },
      },
    ],
    effect: { kind: 'distributeCounters', to: { kind: 'target', id: 't1' }, counter: '+1/+1' },
  }) as Ability;

describe('the registry lists what the engine runs', () => {
  test.each(['amount:countersOnAffected', 'keyword:evolve'] as const)('%s', (ref) => {
    expect(isFeatureSupported(ref)).toBe(true);
  });
});

describe('a division of the X the permanent was cast with', () => {
  test('is allowed in the enters trigger of the permanent itself, when its cost has an {X}', () => {
    expect(issues(creature([enters({ kind: 'this' }, { kind: 'enteredX' })]))).toEqual([]);
  });

  test('is refused for the enters trigger of another permanent', () => {
    expect(
      issues(creature([enters({ types: ['creature'] }, { kind: 'enteredX' })])).length,
    ).toBeGreaterThan(0);
  });

  test('is refused when the cost has no {X}', () => {
    expect(
      issues(creature([enters({ kind: 'this' }, { kind: 'enteredX' })], ['G'])).length,
    ).toBeGreaterThan(0);
  });

  test('is refused in any ability that is not a trigger of an entering permanent', () => {
    const upkeep = {
      ...enters({ kind: 'this' }, { kind: 'enteredX' }),
      trigger: { kind: 'upkeep', whose: 'you' },
    } as Ability;
    expect(issues(creature([upkeep])).length).toBeGreaterThan(0);
  });
});

describe('countersOnAffected', () => {
  const group = (power: unknown, toughness: unknown): Ability =>
    ({
      kind: 'static',
      static: {
        kind: 'modifyPt',
        subject: { kind: 'filter', filter: { types: ['creature'], controller: 'you' } },
        power,
        toughness,
      },
    }) as Ability;

  test('is a plain static +N/+N of a group', () => {
    const amount = { kind: 'countersOnAffected', counter: '+1/+1' };
    expect(issues(creature([group(amount, amount)], ['G']))).toEqual([]);
    expect(issues(creature([group({ kind: 'countersOnAffected' }, 0)], ['G']))).toEqual([]);
  });

  test('names a kind of counter or none, not an empty one', () => {
    expect(
      issues(creature([group({ kind: 'countersOnAffected', counter: '' }, 0)], ['G'])).length,
    ).toBeGreaterThan(0);
  });
});

describe('an enters-with count of the commander casts (CR 903.8, 614.12)', () => {
  const entersWith = (count: unknown): Ability =>
    ({
      kind: 'replacement',
      replacement: { kind: 'entersWithCounters', counter: '+1/+1', count },
    }) as Ability;

  test('is allowed with no multiple or a multiple of 2 or more', () => {
    expect(issues(creature([entersWith({ kind: 'commanderCasts' })], ['G']))).toEqual([]);
    expect(issues(creature([entersWith({ kind: 'commanderCasts', times: 2 })], ['G']))).toEqual([]);
  });

  test('refuses a multiple of 1 or a fraction', () => {
    expect(
      issues(creature([entersWith({ kind: 'commanderCasts', times: 1 })], ['G'])).length,
    ).toBeGreaterThan(0);
    expect(
      issues(creature([entersWith({ kind: 'commanderCasts', times: 2.5 })], ['G'])).length,
    ).toBeGreaterThan(0);
  });
});
