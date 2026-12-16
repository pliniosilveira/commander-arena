// validateCard for "exile another creature you control until this creature leaves the battlefield. When you do, distribute X +1/+1 counters among any number of target creatures,
// where X is the exiled creature's power" (SYNTHETIC cards defined here; CR 610.3, 608.2d, 603.12, 608.2h, 601.2d, 603.3d): a single choice of a permanent exiled until the permanent with
// the ability leaves, and the reflexive ability that carries what was exiled (`reflexive.carriesMovedFrom`) and divides its power (`divide.total` of `powerOf` `movedFrom`).
import { describe, expect, test } from 'vitest';
import { isFeatureSupported } from '../src/ast/features';
import type { Ability, Effect, TargetSpec } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import { singleFace } from '../src/cards/fixtures/helpers';

const issues = (card: ReturnType<typeof singleFace>) =>
  validateCard(card).map((i) => `${i.path}: ${i.message}`);

const creature = (abilities: readonly Ability[]) =>
  singleFace({
    name: 'SYNTHETIC Test Sentinel',
    manaCost: ['2', 'G', 'W'],
    types: ['creature'],
    subtypes: ['Hyena'],
    colors: ['G', 'W'],
    colorIdentity: ['G', 'W'],
    power: 3,
    toughness: 3,
    oracleText: 'test',
    abilities: [...abilities],
  });

const ownCreature = {
  types: ['creature'],
  zone: 'battlefield',
  controller: 'you',
  other: true,
} as const;

const exile = (over: Record<string, unknown> = {}): Effect =>
  ({
    kind: 'moveToZone',
    objects: { kind: 'choose', filter: ownCreature },
    to: 'exile',
    untilSourceLeaves: true,
    ...over,
  }) as Effect;

const divided = (total: unknown): TargetSpec =>
  ({
    id: 't1',
    what: { kind: 'object', filter: { types: ['creature'] } },
    divide: { total },
  }) as TargetSpec;

const reflexive = (over: Record<string, unknown> = {}, total: unknown = POWER): Effect =>
  ({
    kind: 'reflexive',
    carriesMovedFrom: true,
    targets: [divided(total)],
    effect: { kind: 'distributeCounters', to: { kind: 'target', id: 't1' }, counter: '+1/+1' },
    ...over,
  }) as Effect;

const POWER = { kind: 'powerOf', of: { kind: 'movedFrom' } };

const enters = (effect: Effect): Ability => ({
  kind: 'triggered',
  trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
  effect,
});

const sequence = (...effects: Effect[]): Effect => ({ kind: 'sequence', effects });

describe('the registry lists what the engine runs', () => {
  test.each([
    'ability:chooseExileUntilLeaves',
    'ability:reflexiveMovedFrom',
    'selector:movedFrom',
  ] as const)('%s', (ref) => {
    expect(isFeatureSupported(ref)).toBe(true);
  });
});

describe('a single choice exiled until the permanent with the ability leaves', () => {
  test('is allowed in an ability of a permanent (the controller chooses as it resolves, CR 608.2d)', () => {
    expect(issues(creature([enters(exile())]))).toEqual([]);
  });

  test('the any-number choice is still allowed', () => {
    expect(
      issues(
        creature([
          enters(
            exile({
              objects: {
                kind: 'choose',
                filter: { ...ownCreature, other: undefined },
                anyNumber: true,
                optional: true,
              },
            }),
          ),
        ]),
      ),
    ).toEqual([]);
  });

  test('is refused in a spell, which has no permanent to leave the battlefield', () => {
    const spell = singleFace({
      name: 'SYNTHETIC Test Banish',
      manaCost: ['1', 'W'],
      types: ['sorcery'],
      colors: ['W'],
      colorIdentity: ['W'],
      oracleText: 'test',
      spell: { effect: exile() },
    });
    expect(issues(spell).length).toBeGreaterThan(0);
  });

  test('is refused for a choice of cards of the graveyard', () => {
    expect(
      issues(
        creature([
          enters(
            exile({
              objects: {
                kind: 'choose',
                filter: { types: ['creature'], zone: 'graveyard', controller: 'you' },
              },
            }),
          ),
        ]),
      ),
    ).not.toEqual([]);
  });
});

describe('the reflexive ability that carries what the effect before it moved', () => {
  test('divides the power of the creature exiled, as it last was (CR 603.12, 608.2h, 601.2d)', () => {
    expect(issues(creature([enters(sequence(exile(), reflexive()))]))).toEqual([]);
  });

  test('is refused when no effect before it moves anything', () => {
    expect(
      issues(
        creature([
          enters(
            sequence(
              { kind: 'gainLife', amount: 1, player: { kind: 'you' } } as Effect,
              reflexive(),
            ),
          ),
        ]),
      ).length,
    ).toBeGreaterThan(0);
  });

  test('carriesMovedFrom is true or absent', () => {
    expect(
      issues(creature([enters(sequence(exile(), reflexive({ carriesMovedFrom: false })))])).length,
    ).toBeGreaterThan(0);
  });

  test('a division reads the power of the object moved only in a reflexive ability that carries it', () => {
    // No carriesMovedFrom: the reflexive ability knows nothing of the object, so its division cannot read it.
    expect(
      issues(creature([enters(sequence(exile(), reflexive({ carriesMovedFrom: undefined })))]))
        .length,
    ).toBeGreaterThan(0);
    // Nor can the slot of the ability itself.
    expect(
      issues(
        creature([
          {
            kind: 'triggered',
            trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
            targets: [divided(POWER)],
            effect: {
              kind: 'distributeCounters',
              to: { kind: 'target', id: 't1' },
              counter: '+1/+1',
            },
          },
        ]),
      ).length,
    ).toBeGreaterThan(0);
  });

  test('a division reads the power only, of nothing but the object moved', () => {
    expect(
      issues(
        creature([
          enters(
            sequence(exile(), reflexive({}, { kind: 'toughnessOf', of: { kind: 'movedFrom' } })),
          ),
        ]),
      ).length,
    ).toBeGreaterThan(0);
    expect(
      issues(
        creature([
          enters(sequence(exile(), reflexive({}, { kind: 'powerOf', of: { kind: 'moved' } }))),
        ]),
      ).length,
    ).toBeGreaterThan(0);
  });

  test('is not an afterPayment or carriesTarget reflexive ability', () => {
    expect(
      issues(creature([enters(sequence(exile(), reflexive({ afterPayment: true })))])).length,
    ).toBeGreaterThan(0);
  });
});
