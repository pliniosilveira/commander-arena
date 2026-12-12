// Fallout energy group A: what `validateCard` allows of the energy trigger and of the reflexive ability that names the target of the ability that created it
// (Brotherhood Scribe: CR 107.14, 603.2; Behemoth of Vault 0: CR 603.12, 608.2b, 118.1).
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type Ability, validateCard } from '../src/index';

const base = {
  manaCost: ['1'],
  colors: [],
  colorIdentity: [],
  oracleText: 'Test.',
} as const;

const artifact = (abilities: readonly Ability[]) =>
  singleFace({ ...base, name: 'SYNTHETIC Test Artifact', types: ['artifact'], abilities });

const messages = (card: Parameters<typeof validateCard>[0]) =>
  validateCard(card).map((i) => i.message);

const draw = { kind: 'draw', player: { kind: 'you' }, count: 1 } as const;

describe('the energyGained trigger', () => {
  const card = (trigger: unknown) =>
    artifact([{ kind: 'triggered', trigger, effect: draw } as Ability]);

  test('of the controller, in their own turn', () => {
    expect(messages(card({ kind: 'energyGained', who: 'you', duringTurn: 'you' }))).toEqual([]);
  });

  test('of any player, with no turn', () => {
    expect(messages(card({ kind: 'energyGained', who: 'any' }))).toEqual([]);
  });

  test('only the controller’s turn can be named', () => {
    expect(
      messages(card({ kind: 'energyGained', who: 'you', duringTurn: 'opponent' })),
    ).not.toEqual([]);
  });
});

describe('a reflexive ability that carries the target of the ability that created it', () => {
  const dies = (reflexive: Record<string, unknown>, targets = true): Ability =>
    ({
      kind: 'triggered',
      trigger: { kind: 'dies', what: { kind: 'this' } },
      ...(targets
        ? {
            targets: [{ id: 't1', what: { kind: 'object', filter: { zone: 'battlefield' } } }],
          }
        : {}),
      effect: {
        kind: 'mayPay',
        cost: [{ kind: 'energy', count: 1 }],
        effect: {
          kind: 'reflexive',
          afterPayment: true,
          effect: { kind: 'destroy', objects: { kind: 'moved' } },
          ...reflexive,
        },
      },
    }) as Ability;

  test('after a payment, in an ability with a target', () => {
    expect(messages(artifact([dies({ carriesTarget: true })]))).toEqual([]);
  });

  test('not in an ability with no target', () => {
    expect(messages(artifact([dies({ carriesTarget: true }, false)]))).not.toEqual([]);
  });

  test('not beside the objects an earlier effect moved', () => {
    expect(
      messages(artifact([dies({ carriesTarget: true, carriesMoved: true, ifMoved: true })])),
    ).not.toEqual([]);
  });
});
