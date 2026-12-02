/**
 * The web side of "Choose a color" while an effect resolves (Oona, Queen of the Fae; CR 105.1, 608.2d): a `chooseOption` decision of purpose 'resolvingColor', which goes through the
 * dialog of the named options (no new dialog kind), the words of its answer and its public log line.
 */
import type { ChooseOptionDecision, GameState } from '@commander-arena/engine';
import { expect, test } from 'vitest';
import { optionText, purposeNoun } from '../src/game/chosen';
import { describeEvent } from '../src/game/describe';
import { namedOptionRows } from '../src/ui/decisions/option-names';

const ASK = {
  id: 'd1',
  kind: 'chooseOption',
  seat: 0,
  purpose: 'resolvingColor',
  options: ['W', 'U', 'B', 'R', 'G'],
  source: 'o7',
  sourceName: 'Oona, Queen of the Fae',
  sourceOracleText:
    '{X}{U/B}: Choose a color. Target opponent exiles the top X cards of their library.',
} as unknown as ChooseOptionDecision;

test('one button for each of the five colors, with the color’s name', () => {
  expect(namedOptionRows(ASK).map((r) => r.label)).toEqual([
    'White',
    'Blue',
    'Black',
    'Red',
    'Green',
  ]);
});

test('the words of the answer and its noun', () => {
  expect(optionText('resolvingColor', 'G')).toBe('Green');
  expect(purposeNoun('resolvingColor')).toBe('color');
});

test('the log line says the color, for the opponent too', () => {
  const asked = (seat: number) =>
    ({
      pending: { ...ASK, seat },
      objects: {},
      lki: { o7: { characteristics: { name: 'Oona, Queen of the Fae' } } },
    }) as unknown as GameState;
  const event = (seat: number, option: string) =>
    ({ kind: 'optionChosen', seat, source: 'o7', purpose: 'resolvingColor', option }) as const;
  expect(describeEvent(event(0, 'G'), asked(0), asked(0), 0)?.text).toBe(
    'You choose Green for Oona, Queen of the Fae.',
  );
  expect(describeEvent(event(1, 'U'), asked(1), asked(1), 0)?.text).toBe(
    'Opponent chooses Blue for Oona, Queen of the Fae.',
  );
});
