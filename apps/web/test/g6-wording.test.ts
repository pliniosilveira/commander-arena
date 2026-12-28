// The words the screen says for Deadpool's exchange of text boxes (CR 612.5) and Gilded Drake's ability. The decision and the objects are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { entersAsCopyText } from '../src/game/dragons-text';
import {
  entersCopyConfirm,
  entersCopyDetail,
  entersCopyPrompt,
} from '../src/ui/decisions/permanents-dragons';

const index = new Map([
  ['o1', { id: 'o1', name: 'SYNTHETIC Trader', oracleText: 'SYNTHETIC' }],
  ['o2', { id: 'o2', name: 'SYNTHETIC Angel', oracleText: 'SYNTHETIC' }],
]) as unknown as Parameters<typeof entersCopyPrompt>[1];

const decision = {
  subject: 'o1',
  source: 'o1',
  legal: ['o2'],
  min: 0,
  exchangeText: true,
} as const;

describe('an exchange of text boxes as a permanent enters', () => {
  test('the prompt, the second line and the button say exchange, not copy', () => {
    expect(entersCopyPrompt(decision, index, 'creature')).toBe(
      'Choose a creature to exchange text boxes with, or none, as SYNTHETIC Trader enters.',
    );
    expect(entersCopyDetail([], decision, index)).toBe(
      'Click a creature, or Confirm to exchange with none.',
    );
    expect(entersCopyDetail(['o2'], decision, index)).toContain('Exchanging with SYNTHETIC Angel');
    expect(entersCopyConfirm([], decision)).toBe('Exchange nothing');
    expect(entersCopyConfirm(['o2'], decision)).toBe('Exchange');
  });

  test('the rules text of the replacement', () => {
    expect(
      entersAsCopyText(
        {
          kind: 'entersAsCopy',
          what: { types: ['creature'], other: true },
          duration: 'permanent',
          optional: true,
          exchangeTextBox: true,
        },
        'creature',
      ),
    ).toBe("As this creature enters, you may exchange its text box and another creature's");
  });
});
