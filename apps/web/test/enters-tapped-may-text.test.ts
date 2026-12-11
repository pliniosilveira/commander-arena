import type { ConfirmOptionalDecision } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { optionalAsk } from '../src/ui/decisions/optional';
import { lookupIndexFor } from './decisions-helpers';

/** "You may have ~ enter tapped. If you do, you get two rad counters" (CR 614.1c, 122.1i): the question names the counters, and the buttons say what each answer does. */
const ask = (rad: number) =>
  optionalAsk(
    {
      kind: 'confirmOptional',
      id: 'd1',
      seat: 0,
      source: 'o1',
      sourceName: 'Mariposa Military Base',
      sourceOracleText: '',
      mayTapForRad: { rad },
    } as unknown as ConfirmOptionalDecision,
    lookupIndexFor([]),
  );

describe('the enter-tapped-for-rad-counters question', () => {
  test('says how many counters accepting gives', () => {
    expect(ask(2)).toEqual({
      prompt: 'Have Mariposa Military Base enter tapped? If you do, you get 2 rad counters.',
      yes: 'Enter tapped',
      no: 'Enter untapped',
      cancellable: false,
    });
    expect(ask(1).prompt).toContain('a rad counter.');
  });
});
