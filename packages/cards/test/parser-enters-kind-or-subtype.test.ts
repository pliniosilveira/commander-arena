// Canoptek Spyder: "Whenever another nontoken artifact creature or Vehicle you control enters, draw a card." The engine runs what is lowered in
// packages/engine/test/scenario-xx-enters-kind-or-subtype.test.ts.
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

const REAL =
  'Fabricator Claw Array — Whenever another nontoken artifact creature or Vehicle you control enters, draw a card.';

describe('another nontoken artifact creature or Vehicle you control enters', () => {
  test('lowers to an enters trigger of a filter with two members', () => {
    expect(readAll(REAL, 'creature', ['Necron']).abilities).toMatchObject([
      {
        kind: 'triggered',
        trigger: {
          kind: 'entersBattlefield',
          what: {
            controller: 'you',
            token: false,
            other: true,
            anyOf: [{ types: ['artifact', 'creature'] }, { subtypes: ['Vehicle'] }],
          },
        },
        effect: { kind: 'draw' },
      },
    ]);
  });

  test.each([
    'Whenever another nontoken artifact creature or Vehicle an opponent controls enters, draw a card.',
    'Whenever another nontoken artifact creature or vehicle you control enters, draw a card.',
    'Whenever another nontoken artifact creature or Vehicle you control enters tapped, draw a card.',
  ])('is dropped, never half read (SYNTHETIC): %s', (text) => {
    expect(dropped(text, 'creature', ['Necron']).text).toBe(text);
  });
});
