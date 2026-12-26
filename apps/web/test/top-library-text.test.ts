// The screen's words for the library spells: the question of the card just exiled that may be taken (CR 701.13, 608.2d) and the reveal until the chosen name (CR 201.4, 701.20a).
import type { ConfirmOptionalDecision, ObjectView } from '@commander-arena/engine';
import { expect, test } from 'vitest';
import { revealUntilText } from '../src/game/dinosaurs-text';
import { optionalAsk } from '../src/ui/decisions/optional';
import { lookupIndexFor } from './decisions-helpers';

test('the card just exiled is named in the question', () => {
  const card = {
    id: 'o9',
    name: 'Sol Ring',
    manaCost: ['1'],
    controller: 0,
    owner: 0,
    zone: 'exile',
  } as unknown as ObjectView;
  const d = {
    kind: 'confirmOptional',
    seat: 0,
    source: 'o20',
    sourceName: 'SYNTHETIC Pact',
    sourceOracleText: '',
    purpose: 'takeExiled',
    subject: 'o9',
  } as unknown as ConfirmOptionalDecision;
  const ask = optionalAsk(d, lookupIndexFor([card]));
  expect(ask.prompt).toContain('you exiled Sol Ring');
  expect(ask.yes).toBe('Put it into my hand');
  expect(ask.cancellable).toBe(false);
});

test('the reveal until the chosen name says that the rest is exiled', () => {
  expect(
    revealUntilText({
      kind: 'revealUntil',
      filter: { chosenName: true },
      put: 'hand',
      rest: 'exile',
    }),
  ).toContain('exile the other cards');
});
