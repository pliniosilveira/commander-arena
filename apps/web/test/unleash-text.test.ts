/**
 * The web side of Unleash (CR 702.98a) as pure models, no DOM: the question and its buttons, the words of an answer and the log line.
 */
import type { GameState } from '@commander-arena/engine';
import { expect, test } from 'vitest';
import { optionText, purposeNoun } from '../src/game/chosen';
import { describeEvent } from '../src/game/describe';
import { chipsOf } from '../src/ui/board/keywords';
import {
  isUnleashChoice,
  namedOptionPrompt,
  namedOptionRows,
} from '../src/ui/decisions/option-names';
import { optionPrompt } from '../src/ui/decisions/option-picker';

const UNLEASH = {
  purpose: 'unleash',
  options: ['counter', 'none'],
  sourceName: 'Tesak, Judith’s Hellhound',
  sourceOracleText: 'Unleash',
} as const;

test('the unleash question: a prompt, and a button for the counter and one for none', () => {
  expect(isUnleashChoice(UNLEASH)).toBe(true);
  expect(namedOptionPrompt(UNLEASH)).toBe(
    'As Tesak, Judith’s Hellhound enters, choose whether it enters with a +1/+1 counter (unleash).',
  );
  expect(optionPrompt(UNLEASH)).toBe(namedOptionPrompt(UNLEASH));
  expect(namedOptionRows(UNLEASH).map((r) => [r.option, r.label])).toEqual([
    ['counter', 'A +1/+1 counter'],
    ['none', 'No counter'],
  ]);
});

test('a second instance says it asks again', () => {
  expect(namedOptionPrompt({ ...UNLEASH, riotSoFar: ['counter'] })).toContain(
    'Another instance asks again.',
  );
});

test('the words of an unleash answer', () => {
  expect(optionText('unleash', 'counter')).toBe('a +1/+1 counter');
  expect(optionText('unleash', 'none')).toBe('no counter');
  expect(purposeNoun('unleash')).toBe('unleash choice');
});

test('the log line: "You choose a +1/+1 counter for X (unleash)."', () => {
  const asked = (seat: number) =>
    ({
      pending: { kind: 'chooseOption', seat, source: 'o7', ...UNLEASH },
      objects: {},
      lki: {},
    }) as unknown as GameState;
  const event = (seat: number, option: string) =>
    ({ kind: 'optionChosen', seat, source: 'o7', purpose: 'unleash', option }) as const;
  const you = describeEvent(event(0, 'counter'), asked(0), asked(0), 0);
  expect(you?.text).toBe('You choose a +1/+1 counter for Tesak, Judith’s Hellhound (unleash).');
  expect(you?.rule).toBe('CR 702.98a');
  const them = describeEvent(event(1, 'none'), asked(1), asked(1), 0);
  expect(them?.text).toBe('Opponent chooses no counter for Tesak, Judith’s Hellhound (unleash).');
});

test('a creature with unleash shows a chip', () => {
  const chips = chipsOf({ keywords: ['unleash'], restrictions: [], oracleText: 'Unleash' });
  expect(chips.map((c) => c.short)).toEqual(['Unl']);
  expect(chips[0]?.full).toContain('Unleash');
});
