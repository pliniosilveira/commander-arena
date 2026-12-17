/**
 * The words of the energy replacement effects (issue 114: Aether Refinery, Izzet Generatorium) as pure models: the ability, the question of their order (CR 616.1) and the amount
 * "for each {E} you've paid or lost this turn" (CR 107.14). No DOM.
 */
import type { ChooseOptionDecision } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { amountPhrase } from '../src/game/amount-text';
import { replacementWording } from '../src/game/static-text';
import {
  namedOptionRows,
  replacementPrompt,
  replacementTitle,
} from '../src/ui/decisions/option-names';

const question: ChooseOptionDecision['replacement'] = {
  energy: { seat: 0, amount: 1 },
  choices: [
    { kind: 'energy', option: 'a', text: 'Get twice that much energy', outcome: { amount: 3 } },
    { kind: 'energy', option: 'b', text: 'Get 1 more energy', outcome: { amount: 4 } },
  ],
};

describe('energy replacement words', () => {
  test('the abilities', () => {
    expect(replacementWording({ kind: 'energyGainDouble' })).toBe(
      'If you would get one or more {E}, you get twice that many {E} instead',
    );
    expect(replacementWording({ kind: 'energyGainBonus', amount: 1 })).toBe(
      'If you would get one or more {E}, you get that many plus 1 {E} instead',
    );
    // CR 701.17a, 614.1a (The Water Crystal).
    expect(replacementWording({ kind: 'millPlus', players: 'opponents', extra: 4 })).toBe(
      'If an opponent would mill one or more cards, they mill that many cards plus 4 instead',
    );
  });

  test('the question of their order, and what each order gives', () => {
    expect(replacementTitle({ replacement: question })).toBe('Energy replacement');
    expect(replacementPrompt(question)).toBe(
      'You would get 1 energy. Several effects change that amount. Choose which to apply first.',
    );
    expect(
      namedOptionRows({
        purpose: 'replacement',
        options: ['a', 'b'],
        sourceOracleText: '',
        replacement: question,
      }),
    ).toEqual([
      { option: 'a', label: 'Get twice that much energy', detail: 'Then: 3 energy' },
      { option: 'b', label: 'Get 1 more energy', detail: 'Then: 4 energy' },
    ]);
  });

  test("the amount: the energy you've paid or lost this turn", () => {
    expect(amountPhrase({ kind: 'energyPaidOrLostThisTurn' })).toBe(
      "the amount of {E} you've paid or lost this turn",
    );
  });
});
