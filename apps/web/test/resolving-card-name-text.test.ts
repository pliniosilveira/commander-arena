/**
 * The web side of "Choose a card name" while an effect resolves (Predict, Conundrum Sphinx; CR 201.4): a `chooseOption` decision of purpose 'resolvingCardName', which goes through the
 * typed card name dialog, its prompt, the noun of its answer and its public log line.
 */
import type { ChooseOptionDecision, GameState } from '@commander-arena/engine';
import { expect, test } from 'vitest';
import { optionText, purposeNoun } from '../src/game/chosen';
import { describeEvent } from '../src/game/describe';
import { optionPrompt } from '../src/ui/decisions/option-picker';

const ASK = {
  id: 'd1',
  kind: 'chooseOption',
  seat: 0,
  purpose: 'resolvingCardName',
  options: ['Island', 'Predict'],
  source: 'o7',
  sourceName: 'Predict',
  sourceOracleText: 'Choose a card name, then target player mills a card.',
} as unknown as ChooseOptionDecision;

test('the prompt asks for any card name, not a nonland one', () => {
  expect(optionPrompt(ASK)).toBe('Choose a card name (Predict).');
});

test('the words of the answer and its noun', () => {
  expect(optionText('resolvingCardName', 'Sol Ring')).toBe('Sol Ring');
  expect(purposeNoun('resolvingCardName')).toBe('card name');
});

test('the log line says the name, for the opponent too', () => {
  const asked = (seat: number) =>
    ({
      pending: { ...ASK, seat },
      objects: {},
      lki: { o7: { characteristics: { name: 'Predict' } } },
    }) as unknown as GameState;
  const event = (seat: number, option: string) =>
    ({ kind: 'optionChosen', seat, source: 'o7', purpose: 'resolvingCardName', option }) as const;
  expect(describeEvent(event(1, 'Sol Ring'), asked(1), asked(1), 0)?.text).toContain('Sol Ring');
});
