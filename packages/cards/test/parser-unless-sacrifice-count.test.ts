// Tomb Blade: "that player loses life equal to the number of creatures they control unless they sacrifice a creature of their choice." The "they" of the unless clause is the player hit,
// not the creatures the amount counts (CR 608.2c, 118.12a). The engine runs what is lowered in packages/engine/test/scenario-xx-unless-sacrifice-count.test.ts.
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

const REAL =
  'Whenever ~ deals combat damage to a player, that player loses life equal to the number of creatures they control unless they sacrifice a creature of their choice.';

describe('loses life equal to the number of creatures they control unless they sacrifice a creature', () => {
  test('lowers to an unless of the player hit, with a count of their creatures', () => {
    expect(readAll(REAL, 'creature', ['Necron']).abilities).toMatchObject([
      {
        kind: 'triggered',
        trigger: { kind: 'dealsCombatDamage', to: 'player' },
        effect: {
          kind: 'unlessPays',
          player: { kind: 'triggerPlayer' },
          cost: [{ kind: 'sacrifice', what: { types: ['creature'] } }],
          effect: {
            kind: 'loseLife',
            player: { kind: 'triggerPlayer' },
            amount: {
              kind: 'countOf',
              filter: { types: ['creature'], controlledBy: { kind: 'triggerPlayer' } },
            },
          },
        },
      },
    ]);
  });

  test('"they" with no player to mean is dropped, never half read (SYNTHETIC)', () => {
    const text =
      'Whenever ~ attacks, you lose life equal to the number of creatures they control unless they sacrifice a creature of their choice.';
    expect(dropped(text, 'creature', ['Necron']).text).toBe(text);
  });
});
