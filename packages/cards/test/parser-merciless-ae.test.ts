// The Merciless Rage deck (issue 203), group A+E: the wordings read, with the engine nodes they lower to, and the near misses they must not read. The engine runs the real
// cards in convert-grammar-engine-merciless-ae.test.ts.
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

describe('Bone Miser: "Whenever you discard a noncreature, nonland card" (CR 701.9a, 205.2)', () => {
  test('two excluded card types are a filter of both', () => {
    const parsed = readAll(
      'Whenever you discard a noncreature, nonland card, draw a card.',
      'creature',
    );
    expect(parsed.abilities).toEqual([
      {
        kind: 'triggered',
        trigger: {
          kind: 'discarded',
          who: 'you',
          filter: { notTypes: ['creature', 'land'] },
        },
        effect: { kind: 'draw', count: 1, player: { kind: 'you' } },
      },
    ]);
  });

  test('other players and batches (SYNTHETIC)', () => {
    const opp = readAll(
      'Whenever an opponent discards a noncreature, nonland card, you gain 1 life.',
      'creature',
    );
    expect(opp.abilities[0]).toMatchObject({
      trigger: { who: 'opponent', filter: { notTypes: ['creature', 'land'] } },
    });
    const batch = readAll(
      'Whenever you discard one or more noncreature, nonland cards, you gain 1 life.',
      'creature',
    );
    expect(batch.abilities[0]).toMatchObject({
      trigger: { batch: true, filter: { notTypes: ['creature', 'land'] } },
    });
  });

  test.each([
    'Whenever you discard a noncreature nonland card, draw a card.',
    'Whenever you discard a noncreature, land card, draw a card.',
    'Whenever you discard a noncreature, nonland, nonartifact card, draw a card.',
    'Whenever you discard an noncreature, nonland card, draw a card.',
  ])('is not read: %s', (text) => {
    expect(dropped(text, 'creature')).toMatchObject({ reason: 'unrecognised' });
  });
});
