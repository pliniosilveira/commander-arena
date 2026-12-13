// Cryptek: "{1}{B}, {T}: Choose another target artifact creature you control. When that creature dies this turn, return it to the battlefield tapped under your control."
// The engine runs it in packages/engine/test/scenario-xx-cryptek-dies-return-tapped.test.ts.
import { describe, expect, test } from 'vitest';
import { readAll } from './parser-p5-helpers';

describe('choose another target artifact creature, return it tapped when it dies this turn', () => {
  test('lowers to a delayed dies ability returning the card tapped under the controller', () => {
    expect(
      readAll(
        '{1}{B}, {T}: Choose another target artifact creature you control. When that creature dies this turn, return it to the battlefield tapped under your control.',
        'creature',
        ['Necron'],
      ).abilities,
    ).toMatchObject([
      {
        kind: 'activated',
        effect: {
          kind: 'delayedDies',
          effect: {
            kind: 'moveToZone',
            objects: { kind: 'triggerCard' },
            to: 'battlefield',
            tapped: true,
            controller: 'you',
          },
        },
      },
    ]);
  });
});
