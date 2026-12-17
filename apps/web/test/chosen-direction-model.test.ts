/**
 * The web side of "As this creature enters, choose left or right" (Pramikon, Sky Rampart, CR 614.12a, 101.4) as pure models: the prompt, the words of the buttons, the log
 * words and the label of the permanent that remembers the direction. No DOM.
 */
import { describe, expect, test } from 'vitest';
import { chosenLabel, optionText, purposeNoun } from '../src/game/chosen';
import { namedOptionPrompt, namedOptionRows } from '../src/ui/decisions/option-names';

describe('choose left or right', () => {
  const ask = {
    purpose: 'direction',
    options: ['left', 'right'],
    sourceName: 'Pramikon, Sky Rampart',
    sourceOracleText: '',
    replacement: undefined,
  } as const;

  test('is worded, with a button for each direction', () => {
    expect(namedOptionPrompt(ask as never)).toBe(
      'As Pramikon, Sky Rampart enters, choose left or right.',
    );
    expect(namedOptionRows(ask as never).map((r) => [r.option, r.label])).toEqual([
      ['left', 'Left'],
      ['right', 'Right'],
    ]);
    expect(purposeNoun('direction')).toBe('direction');
    expect(optionText('direction', 'right')).toBe('right');
  });

  test('the permanent shows the direction it chose', () => {
    expect(chosenLabel({ chosen: { direction: 'left' } })).toEqual({
      short: 'Left',
      title: 'Chosen direction: Left',
      heading: 'Chosen direction',
    });
  });
});
