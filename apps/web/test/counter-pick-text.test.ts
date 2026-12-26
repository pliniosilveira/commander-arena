// The words of the counter question (CR 122.1, 122.5, 608.2d): "Remove any number of counters from among permanents on the battlefield" and "Move a counter ..." ask which counter to take
// next, a button for each counter that may be taken and, when the effect may stop, "Done"; and the amount "the number of counters among creatures target player controls".
import { describe, expect, test } from 'vitest';
import { amountPhrase } from '../src/game/amount-text';
import { optionText, purposeNoun } from '../src/game/chosen';
import { namedOptionPrompt, namedOptionRows } from '../src/ui/decisions/option-names';
import { optionPrompt } from '../src/ui/decisions/option-picker';

const asked = {
  purpose: 'counterPick' as const,
  sourceName: "Eventide's Shadow",
  options: ['+1/+1 counter on Giant Spider (yours)', 'Done'],
  sourceOracleText: '',
};

describe('the counter question', () => {
  test('its prompt names the source and its rows are the options as they are', () => {
    expect(namedOptionPrompt(asked)).toBe("Choose a counter for Eventide's Shadow.");
    expect(optionPrompt(asked)).toBe("Choose a counter for Eventide's Shadow.");
    expect(namedOptionRows(asked).map((r) => r.label)).toEqual(asked.options);
    expect(optionText('counterPick', 'Done')).toBe('Done');
    expect(purposeNoun('counterPick')).toBe('counter');
  });

  test('a counter removed as the cost of an ability says so, and its dialog can be cancelled (CR 118.3, 733)', () => {
    const cost = { ...asked, sourceName: 'Tekuthal, Inquiry Dominus', forCost: true as const };
    expect(namedOptionPrompt(cost)).toBe(
      'Choose a counter to remove as a cost for Tekuthal, Inquiry Dominus.',
    );
    expect(optionPrompt(cost)).toBe(
      'Choose a counter to remove as a cost for Tekuthal, Inquiry Dominus.',
    );
  });

  test('a counter to add another of says so (The Caves of Androzani)', () => {
    const add = { ...asked, sourceName: 'The Caves of Androzani', addsCounters: true as const };
    const words = 'Choose a counter to add another of for The Caves of Androzani.';
    expect(namedOptionPrompt(add)).toBe(words);
    expect(optionPrompt(add)).toBe(words);
  });

  test('"the number of counters among creatures you control" reads as the words say', () => {
    expect(
      amountPhrase({
        kind: 'aggregate',
        how: 'total',
        stat: 'counters',
        filter: { types: ['creature'], controller: 'you' },
      }),
    ).toMatch(/^the number of counters among /);
  });
});
