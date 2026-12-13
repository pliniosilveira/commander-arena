// Szarekh, the Silent King: "Whenever ~ attacks, mill three cards. You may put an artifact creature card or Vehicle card from among the cards milled this way into your hand."
// The choice among the milled cards is the engine's `fromMoved` selector (CR 608.2c, 608.2d, 701.17a); the second kind may leave out its article.
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

const TEXT =
  'Whenever ~ attacks, mill three cards. You may put an artifact creature card or Vehicle card from among the cards milled this way into your hand.';

describe('put one of two kinds of card from among the cards milled this way into your hand', () => {
  test('lowers to a mill, then an optional choice among the cards it moved', () => {
    const [ability] = readAll(TEXT, 'creature', ['Necron']).abilities;
    expect(ability).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'attacks' },
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'mill' },
          {
            kind: 'moveToZone',
            to: 'hand',
            objects: {
              kind: 'choose',
              optional: true,
              fromMoved: true,
              filter: {
                zone: 'graveyard',
                controller: 'you',
                anyOf: [{ types: ['artifact', 'creature'] }, { subtypes: ['Vehicle'] }],
              },
            },
          },
        ],
      },
    });
  });

  test('two kinds with an article each and no limit read the same way', () => {
    const text =
      'Whenever ~ attacks, mill three cards. You may put a Plains card or a creature card from among the cards milled this way into your hand.';
    expect(readAll(text, 'creature', ['Necron']).abilities).toHaveLength(1);
  });

  test('three kinds are dropped, never half read (SYNTHETIC)', () => {
    const text =
      'Whenever ~ attacks, mill three cards. You may put a land card or a creature card or an artifact card from among the cards milled this way into your hand.';
    expect(dropped(text, 'creature', ['Necron']).text).not.toBe('');
  });
});
