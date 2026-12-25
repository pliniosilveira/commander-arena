/**
 * The web side of "As this artifact enters, choose two colors" (Seal of the Guildpact, CR 105.2, 614.12a, 607.2d) as pure models: the prompt, the words of the buttons (one for each
 * pair), and the label of the permanent that remembers the colors. No DOM.
 */
import { describe, expect, test } from 'vitest';
import { chosenLabel, optionText, purposeNoun } from '../src/game/chosen';
import { namedOptionPrompt, namedOptionRows } from '../src/ui/decisions/option-names';

describe('choose two colors', () => {
  const ask = {
    purpose: 'twoColors',
    options: ['W+U', 'U+R'],
    sourceName: 'Seal of the Guildpact',
    sourceOracleText: '',
    replacement: undefined,
  } as const;

  test('is worded, with a button for each pair', () => {
    expect(namedOptionPrompt(ask as never)).toBe(
      'As Seal of the Guildpact enters, choose two colors.',
    );
    expect(namedOptionRows(ask as never).map((r) => [r.option, r.label])).toEqual([
      ['W+U', 'White and Blue'],
      ['U+R', 'Blue and Red'],
    ]);
    expect(purposeNoun('twoColors')).toBe('two colors');
    expect(optionText('twoColors', 'U+R')).toBe('Blue and Red');
  });

  test('the permanent shows the colors it chose', () => {
    expect(chosenLabel({ chosen: { colors: ['U', 'R'] } })).toEqual({
      short: 'Blue and Red',
      title: 'Chosen colors: Blue and Red',
      heading: 'Chosen colors',
    });
  });
});
