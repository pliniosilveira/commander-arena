// Blame Game deck: what `validateCard` allows of suspect (CR 701.60), of a goad that lasts while the permanent remains (CR 611.2b), of the players-who-lost condition (CR 104.3), of
// the controllers of the creatures of a combat damage batch (CR 603.2c) and of the total power of the creatures goaded this way (CR 608.2c). The rules run in scenario-xx-suspect.test.ts and
// in the card tests of packages/cards.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type Ability, type Effect, validateCard } from '../src/index';

const T1 = { kind: 'target', id: 't1' } as const;

const spell = (effect: Effect) =>
  singleFace({
    name: 'SYNTHETIC Test Spell',
    manaCost: ['1'],
    types: ['instant'],
    colors: [],
    colorIdentity: [],
    oracleText: 'Test.',
    spell: {
      targets: [
        {
          id: 't1',
          what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
        },
      ],
      effect,
    },
  });

const permanent = (abilities: readonly Ability[]) =>
  singleFace({
    name: 'SYNTHETIC Test Permanent',
    manaCost: ['1'],
    types: ['enchantment'],
    colors: [],
    colorIdentity: [],
    oracleText: 'Test.',
    abilities,
  });

const messages = (card: Parameters<typeof validateCard>[0]) =>
  validateCard(card).map((i) => i.message);

describe('suspect (CR 701.60a)', () => {
  test('the effect suspects the creature a target names', () => {
    expect(messages(spell({ kind: 'suspect', objects: T1 }))).toEqual([]);
  });

  test('a target that does not exist is refused', () => {
    expect(
      messages(spell({ kind: 'suspect', objects: { kind: 'target', id: 'missing' } })).length,
    ).toBeGreaterThan(0);
  });

  test('the filters of the designation name the battlefield only', () => {
    const each = (filter: object): Effect =>
      ({ kind: 'goad', objects: { kind: 'each', filter } }) as Effect;
    expect(
      messages(spell(each({ zone: 'battlefield', types: ['creature'], suspected: true }))),
    ).toEqual([]);
    expect(
      messages(spell(each({ zone: 'battlefield', types: ['creature'], goadedOrSuspected: true }))),
    ).toEqual([]);
    expect(messages(spell(each({ zone: 'graveyard', suspected: true }))).length).toBeGreaterThan(0);
    expect(
      messages(spell(each({ zone: 'graveyard', goadedOrSuspected: true }))).length,
    ).toBeGreaterThan(0);
  });

  test('a static ability may not match its subject by the designation: the layers read it before it is known', () => {
    const ability: Ability = {
      kind: 'static',
      static: {
        kind: 'modifyPt',
        subject: { kind: 'filter', filter: { types: ['creature'], suspected: true } },
        power: 1,
        toughness: 1,
      },
    };
    expect(messages(permanent([ability])).length).toBeGreaterThan(0);
  });
});

describe('a goad for as long as the permanent remains (CR 611.2b, 701.15a)', () => {
  const trigger = (effect: Effect): Ability => ({
    kind: 'triggered',
    trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
    targets: [
      { id: 't1', what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } } },
    ],
    effect,
  });

  test('it is the effect of an ability of a permanent', () => {
    expect(
      messages(permanent([trigger({ kind: 'goad', objects: T1, whileSourceRemains: true })])),
    ).toEqual([]);
  });

  test('a spell has no permanent that remains', () => {
    expect(
      messages(spell({ kind: 'goad', objects: T1, whileSourceRemains: true })).length,
    ).toBeGreaterThan(0);
  });

  test('it has one end: not with forever', () => {
    expect(
      messages(
        permanent([
          trigger({ kind: 'goad', objects: T1, whileSourceRemains: true, forever: true }),
        ]),
      ).length,
    ).toBeGreaterThan(0);
  });
});

describe('the players who lost the game (CR 104.3)', () => {
  const when = (count: number): Ability => ({
    kind: 'triggered',
    trigger: { kind: 'step', step: 'beginCombat', whose: 'you' } as never,
    interveningIf: { kind: 'playersLostAtLeast', count },
    effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
  });

  test('a positive number of players', () => {
    expect(messages(permanent([when(2)]))).not.toContain('count must be a positive integer');
    expect(messages(permanent([when(0)]))).toContain('count must be a positive integer');
  });
});

describe('the controllers of the creatures of a combat damage batch (CR 603.2c)', () => {
  const drawByControllers = (trigger: Ability['kind'] extends never ? never : object): Ability =>
    ({
      kind: 'triggered',
      trigger,
      effect: {
        kind: 'draw',
        player: { kind: 'all', of: [{ kind: 'you' }, { kind: 'triggerSourceControllers' }] },
        count: 1,
      },
    }) as Ability;

  test('read in the effect of a combat damage batch trigger', () => {
    expect(
      messages(
        permanent([
          drawByControllers({
            kind: 'combatDamageBatch',
            what: { types: ['creature'], controller: 'opponent' },
            to: 'opponents',
          }),
        ]),
      ),
    ).toEqual([]);
  });

  test('refused anywhere else: "those creatures" names nothing', () => {
    expect(
      messages(
        permanent([drawByControllers({ kind: 'entersBattlefield', what: { kind: 'this' } })]),
      ).length,
    ).toBeGreaterThan(0);
  });
});

describe('the total power of the creatures goaded this way (CR 608.2c)', () => {
  const counters: Effect = {
    kind: 'addCounters',
    objects: { kind: 'this' },
    counter: '+1/+1',
    count: { kind: 'thisWay', what: 'goadedPower' },
  };
  const ability = (effects: readonly Effect[]): Ability => ({
    kind: 'triggered',
    trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
    targets: [
      { id: 't1', what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } } },
    ],
    effect: { kind: 'sequence', effects },
  });

  test('after a goad of the same resolution', () => {
    expect(messages(permanent([ability([{ kind: 'goad', objects: T1 }, counters])]))).toEqual([]);
  });

  test('with no goad before it there is nothing to count', () => {
    expect(messages(permanent([ability([counters])])).length).toBeGreaterThan(0);
  });
});
