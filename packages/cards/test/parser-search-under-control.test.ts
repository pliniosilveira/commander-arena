// "When this creature enters, you may search your library for a Forest card, put it onto the battlefield tapped under target player's control, then shuffle." (Yavimaya Dryad;
// CR 701.23, 110.2a, 115.1). The first block is the real Oracle line (the golden corpus holds the card); the others are near misses the grammar must not read.
import { describe, expect, test } from 'vitest';

import { read, withoutFeature } from './parser-p5-helpers';

const REAL =
  "When this creature enters, you may search your library for a Forest card, put it onto the battlefield tapped under target player's control, then shuffle.";

describe('Yavimaya Dryad (CR 701.23, 110.2a)', () => {
  test('the real text: the player is the target, and the Forest enters tapped under them', () => {
    const parsed = read(REAL, 'creature');
    expect(parsed.unparsed).toEqual([]);
    expect(parsed.abilities).toEqual([
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
        optional: true,
        targets: [{ id: 't1', what: { kind: 'player', filter: 'any' } }],
        effect: {
          kind: 'search',
          player: { kind: 'you' },
          filter: { subtypes: ['Forest'] },
          max: 1,
          controlledBy: { kind: 'target', id: 't1' },
          destinations: [{ zone: 'battlefield', tapped: true, count: 1 }],
          reveal: false,
          shuffle: true,
        },
      },
    ]);
  });

  test('an opponent as the target is read the same way, and an untapped put too', () => {
    const parsed = read(
      REAL.replace("target player's", "target opponent's").replace(
        'battlefield tapped',
        'battlefield',
      ),
      'creature',
    );
    expect(parsed.unparsed).toEqual([]);
    expect(JSON.stringify(parsed.abilities)).toContain(
      '"controlledBy":{"kind":"target","id":"t1"}',
    );
    expect(JSON.stringify(parsed.abilities)).not.toContain('"tapped"');
  });

  test('without the engine feature the line is flagged, not half run', () => {
    const first = withoutFeature('selector:searchControlledBy', REAL);
    expect(first.reason).toBe('notRunnable');
    expect(first.needs).toContain('selector:searchControlledBy');
  });

  test.each([
    ['under your control', REAL.replace("under target player's control", 'under your control')],
    ['under their control', REAL.replace("target player's", 'their')],
    ["under that player's control", REAL.replace('target player', 'that player')],
    ['a reveal', REAL.replace('put it', 'reveal it, put it')],
    [
      'two cards',
      REAL.replace('a Forest card', 'up to two Forest cards').replace('put it', 'put them'),
    ],
  ])('not read: %s', (_name, text) => {
    const parsed = read(text, 'creature');
    expect(JSON.stringify(parsed.abilities)).not.toContain('"controlledBy"');
  });
});
