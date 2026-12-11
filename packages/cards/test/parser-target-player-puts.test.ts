// "{T}: Target opponent whose turn it is puts target nonlegendary creature card from your graveyard onto the battlefield under their control. It gains haste. Goad it. At the beginning of
// the next end step, exile it." (The Beamtown Bullies, CR 115.1, 110.2a, 701.15a, 603.7). The first block is the real Oracle line (the golden corpus holds the card); the others are near
// misses the grammar must not read.
import { describe, expect, test } from 'vitest';

import { read, withoutFeature } from './parser-p5-helpers';

const REAL =
  '{T}: Target opponent whose turn it is puts target nonlegendary creature card from your graveyard onto the battlefield under their control. It gains haste. Goad it. At the beginning of the next end step, exile it.';

describe('The Beamtown Bullies (CR 115.1, 110.2a)', () => {
  test('the real text: the player is the first target, the card the second, and the card enters under the player', () => {
    const parsed = read(REAL, 'creature');
    expect(parsed.unparsed).toEqual([]);
    expect(parsed.abilities).toEqual([
      {
        kind: 'activated',
        cost: [{ kind: 'tap' }],
        targets: [
          { id: 't1', what: { kind: 'player', filter: 'opponentWhoseTurn' } },
          {
            id: 't2',
            what: {
              kind: 'object',
              filter: {
                zone: 'graveyard',
                types: ['creature'],
                notSupertypes: ['legendary'],
                controller: 'you',
              },
            },
          },
        ],
        effect: {
          kind: 'sequence',
          effects: [
            {
              kind: 'moveToZone',
              objects: { kind: 'target', id: 't2' },
              to: 'battlefield',
              controlledBy: { kind: 'target', id: 't1' },
            },
            {
              kind: 'grantKeyword',
              objects: { kind: 'moved' },
              keyword: { kind: 'haste' },
              duration: 'permanent',
            },
            { kind: 'goad', objects: { kind: 'moved' } },
            {
              kind: 'delayedTrigger',
              at: { step: 'endStep', whose: 'each' },
              effect: { kind: 'exile', objects: { kind: 'moved' } },
            },
          ],
        },
      },
    ]);
  });

  test('without the engine feature the line is flagged, not half run', () => {
    const first = withoutFeature('ability:moveControlledBy', REAL);
    expect(first.reason).toBe('notRunnable');
    expect(first.needs).toContain('ability:moveControlledBy');
  });

  test.each([
    ['under your control', REAL.replace('under their control', 'under your control')],
    ['any player', REAL.replace('Target opponent whose turn it is', 'Target player')],
    ['an opponent', REAL.replace('Target opponent whose turn it is', 'Target opponent')],
    ['tapped', REAL.replace('battlefield under', 'battlefield tapped under')],
  ])('not read: %s', (_name, text) => {
    const parsed = read(text, 'creature');
    const control = JSON.stringify(parsed.abilities);
    expect(control).not.toContain('"controlledBy"');
  });
});
