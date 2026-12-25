/**
 * The web side of "Redistribute any number of players' life totals" (Reverse the Sands, CR 119.5) as pure models: the prompt and the words of the buttons. No DOM.
 */
import { describe, expect, test } from 'vitest';
import { optionText, purposeNoun } from '../src/game/chosen';
import { optionPrompt } from '../src/ui/decisions/option-picker';

describe('redistribute life totals', () => {
  const ask = (lifeFor: number) =>
    ({
      purpose: 'redistributeLife',
      sourceName: 'Reverse the Sands',
      seat: 0,
      lifeFor,
    }) as const;

  test('says which player the total is for', () => {
    expect(optionPrompt(ask(0))).toBe('Choose the life total you receive (Reverse the Sands).');
    expect(optionPrompt(ask(2))).toBe(
      'Choose the life total player 3 receives (Reverse the Sands).',
    );
  });

  test('words each total as life', () => {
    expect(optionText('redistributeLife', 'life:30')).toBe('30 life');
    expect(purposeNoun('redistributeLife')).toBe('life total');
  });
});
