// Validation of `includesEquipped` of the `attackBatch` trigger and of `anyTurn` of the `yourCombatPhase` condition (issue 153: Glimmer Lens, Hexplate Wallbreaker). CR 508.1 (the
// creatures of an attack declaration), CR 301.5a (the creature an Equipment is attached to), CR 500.8 and 506.1 (the first combat phase of a turn).
import { describe, expect, test } from 'vitest';
import { type Ability, type CardDefinition, validateCard } from '../src/index';
import { singleFaceCard } from './dsl-helpers';

function equipment(ability: Ability): CardDefinition {
  return singleFaceCard({
    name: 'SYNTHETIC Validation Probe',
    manaCost: ['1'],
    types: ['artifact'],
    subtypes: ['Equipment'],
    colors: [],
    colorIdentity: [],
    oracleText: '',
    abilities: [ability],
  });
}

const messages = (c: CardDefinition) => validateCard(c).map((i) => `${i.path}: ${i.message}`);
const draw = { kind: 'draw', count: 1, player: { kind: 'you' } } as const;
const batch = (extra: Record<string, unknown>): Ability =>
  ({
    kind: 'triggered',
    trigger: { kind: 'attackBatch', who: 'any', atLeast: 2, includesEquipped: true, ...extra },
    effect: draw,
  }) as unknown as Ability;

describe('includesEquipped', () => {
  test('is valid with who any', () => {
    expect(messages(equipment(batch({})))).toEqual([]);
  });

  test('is refused with another who, with includesSource and with a value other than true', () => {
    expect(messages(equipment(batch({ who: 'you' }))).join('\n')).toContain('includesEquipped');
    expect(messages(equipment(batch({ includesSource: true }))).join('\n')).toContain(
      'includesEquipped',
    );
    expect(messages(equipment(batch({ includesEquipped: false }))).join('\n')).toContain(
      'includesEquipped is true when present',
    );
  });
});

describe('yourCombatPhase with anyTurn', () => {
  const withCondition = (condition: unknown): Ability =>
    ({
      kind: 'triggered',
      trigger: { kind: 'attacks', what: { kind: 'attached' } },
      interveningIf: condition,
      effect: { kind: 'extraCombat' },
    }) as unknown as Ability;

  test('is valid as true and refused as another value', () => {
    expect(
      messages(equipment(withCondition({ kind: 'yourCombatPhase', first: true, anyTurn: true }))),
    ).toEqual([]);
    expect(
      messages(equipment(withCondition({ kind: 'yourCombatPhase', anyTurn: false }))).join('\n'),
    ).toContain('anyTurn is true or absent');
  });
});
