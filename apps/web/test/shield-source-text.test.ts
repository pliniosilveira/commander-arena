/**
 * The words of the question of the damage a shield prevents when two or more sources would deal damage at the same time (CR 615.7) as pure models: the
 * title, the prompt and one row for each source, with what the shields prevent of it and what else its damage does. No DOM.
 */
import type { ChooseOptionDecision, ObjectId } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import {
  namedOptionRows,
  replacementPrompt,
  replacementTitle,
} from '../src/ui/decisions/option-names';

const question: ChooseOptionDecision['replacement'] = {
  shield: { to: { kind: 'player', seat: 1 }, amount: 3, combat: true },
  choices: [
    {
      kind: 'shieldSource',
      option: 'shieldSource:o1',
      text: 'Prevent the damage from Serra Angel',
      object: 'o1' as ObjectId,
      objectName: 'Serra Angel',
      outcome: { amount: 4, prevented: 3 },
      traits: [],
    },
    {
      kind: 'shieldSource',
      option: 'shieldSource:o2',
      text: "Prevent the damage from Healer's Hawk",
      object: 'o2' as ObjectId,
      objectName: "Healer's Hawk",
      outcome: { amount: 1, prevented: 1 },
      traits: ['lifelink'],
    },
  ],
};

describe('the shield question (CR 615.7)', () => {
  test('the title and the prompt', () => {
    expect(replacementTitle({ replacement: question })).toBe('Prevention shield');
    expect(replacementPrompt(question)).toBe(
      'Several sources would deal damage to you at the same time. Your shields can prevent 3 more. Choose whose damage they prevent first.',
    );
  });

  test('one row for each source: its damage, what is prevented of it, and what else it does', () => {
    expect(
      namedOptionRows({
        purpose: 'replacement',
        options: ['shieldSource:o1', 'shieldSource:o2'],
        sourceOracleText: '',
        replacement: question,
      }),
    ).toEqual([
      {
        option: 'shieldSource:o1',
        label: 'Prevent the damage from Serra Angel (4)',
        detail: 'Then: 3 of its 4 damage prevented.',
      },
      {
        option: 'shieldSource:o2',
        label: "Prevent the damage from Healer's Hawk (1)",
        detail: 'Then: 1 of its 1 damage prevented. It has lifelink.',
      },
    ]);
  });
});
