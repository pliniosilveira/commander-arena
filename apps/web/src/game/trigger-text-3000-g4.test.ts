import { describe, expect, test } from 'vitest';
import { triggerGist } from '../ui/decisions/ability-label';
import { triggerWording } from './trigger-text';

describe('the words of a trigger', () => {
  test('a batch of sacrificed Foods (Camellia) and a life loss during your turn (Kefka)', () => {
    expect(
      triggerWording(
        { kind: 'permanentSacrificed', by: 'you', filter: { subtypes: ['Food'] }, batch: true },
        { self: 'Kefka' },
      ),
    ).toBe('Whenever you sacrifice one or more Foods');
    expect(
      triggerWording({ kind: 'lifeLost', who: 'opponent', duringTurn: 'you' }, { self: 'Kefka' }),
    ).toBe('Whenever an opponent loses life during your turn');
  });

  test("an X/1 token is said with the amount as its power (Urabrask's Forge)", () => {
    const gist = triggerGist(
      {
        kind: 'triggered',
        trigger: { kind: 'step', step: 'beginCombat', whose: 'you' },
        effect: {
          kind: 'createToken',
          token: {
            kind: 'custom',
            definition: {
              name: 'Phyrexian Horror',
              manaCost: null,
              supertypes: [],
              types: ['creature'],
              subtypes: ['Phyrexian', 'Horror'],
              colors: ['R'],
              power: 0,
              toughness: 1,
              loyalty: null,
              defense: null,
              oracleText: '',
              abilities: [],
            },
            ptAmount: { kind: 'countersOn', of: { kind: 'this' }, counter: 'oil' },
            ptAmountIsPower: true,
          },
          count: 1,
        },
      },
      undefined,
    );
    expect(gist).toContain('/1 ');
    expect(gist).not.toContain('0/1');
    expect(gist).toContain('oil');
  });
});
