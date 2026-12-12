// Resurrection Orb: "Whenever equipped creature dies, return that card to the battlefield under its owner's control at the beginning of the next end step."
// The card the creature became is the one that returns; the engine runs it in packages/engine/test/scenario-xx-orb-returns-host.test.ts.
import { describe, expect, test } from 'vitest';
import { readAll } from './parser-p5-helpers';

describe('return that card at the beginning of the next end step, of the equipped creature', () => {
  test('lowers to a delayed trigger that moves the trigger card under its owner', () => {
    expect(
      readAll(
        "Whenever equipped creature dies, return that card to the battlefield under its owner's control at the beginning of the next end step.",
        'artifact',
        ['Equipment'],
      ).abilities,
    ).toMatchObject([
      {
        kind: 'triggered',
        trigger: { kind: 'dies', what: { kind: 'attached' } },
        effect: {
          kind: 'delayedTrigger',
          at: { step: 'endStep' },
          effect: { kind: 'moveToZone', objects: { kind: 'triggerCard' }, controller: 'owner' },
        },
      },
    ]);
  });
});
