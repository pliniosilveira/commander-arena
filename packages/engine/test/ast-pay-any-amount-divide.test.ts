// "You may pay {X}{X}. When you do, distribute X +1/+1 counters among any number of target Elves." (Numa, Joraga Chieftain; CR 603.12, 603.3d, 601.2d): the reflexive ability of a
// `payAnyAmount` announces its own division as it goes on the stack, and the total it divides may be the number paid (`triggerDamage`). Cards are SYNTHETIC, written here.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import type { Ability, CardDefinition } from '../src/index';
import { validateCard } from '../src/index';

const card = (abilities: readonly Ability[]): CardDefinition =>
  singleFace({
    name: 'SYNTHETIC Paid Divider',
    manaCost: ['2', 'G'],
    types: ['creature'],
    subtypes: ['Elf'],
    colors: ['G'],
    colorIdentity: ['G'],
    power: 1,
    toughness: 1,
    oracleText: 'SYNTHETIC',
    abilities,
  });

const divider = (total: unknown, effect: unknown = { kind: 'distributeCounters' }): Ability =>
  ({
    kind: 'triggered',
    trigger: { kind: 'step', step: 'beginCombat', whose: 'you' },
    effect: {
      kind: 'payAnyAmount',
      cost: ['2'],
      reflexive: {
        targets: [
          {
            id: 't1',
            what: { kind: 'object', filter: { zone: 'battlefield', subtypes: ['Elf'] } },
            divide: { total },
          },
        ],
        effect: { ...(effect as object), to: { kind: 'target', id: 't1' }, counter: '+1/+1' },
      },
    },
  }) as unknown as Ability;

describe('the division of the reflexive ability of a payAnyAmount', () => {
  test('may be the number paid', () => {
    expect(validateCard(card([divider({ kind: 'triggerDamage' })]))).toEqual([]);
  });

  test('may be a fixed number', () => {
    expect(validateCard(card([divider(3)]))).toEqual([]);
  });

  test('needs the effect that puts the counters, as any division does', () => {
    const issues = validateCard(card([divider(3, { kind: 'gainLife', player: { kind: 'you' } })]));
    expect(issues.length).toBeGreaterThan(0);
  });

  test('the number paid is no total outside a payAnyAmount (an ordinary targeted ability)', () => {
    const plain = {
      kind: 'triggered',
      trigger: { kind: 'step', step: 'beginCombat', whose: 'you' },
      targets: [
        {
          id: 't1',
          what: { kind: 'object', filter: { zone: 'battlefield', subtypes: ['Elf'] } },
          divide: { total: { kind: 'triggerDamage' } },
        },
      ],
      effect: { kind: 'distributeCounters', to: { kind: 'target', id: 't1' }, counter: '+1/+1' },
    } as unknown as Ability;
    expect(validateCard(card([plain])).length).toBeGreaterThan(0);
  });
});
