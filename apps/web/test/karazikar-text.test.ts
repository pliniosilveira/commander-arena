/**
 * The words of Karazikar, the Eye Tyrant's first ability on the stack (CR 508.6, 701.15a): "whenever you attack a player" and a target "that player controls", which is the
 * player attacked (`controller: 'triggerAttackedPlayer'`), then the goad. The AST is the one the parser writes for the card. No DOM.
 */
import type { Ability } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { triggerWording } from '../src/game/trigger-text';
import { triggerGist } from '../src/ui/decisions/ability-label';

const CTX = { self: 'Karazikar, the Eye Tyrant', subtypes: [] as string[] };

const KARAZIKAR: Extract<Ability, { kind: 'triggered' }> = {
  kind: 'triggered',
  trigger: { kind: 'attackBatch', who: 'you', atLeast: 1, eachAttackedPlayer: true },
  targets: [
    {
      id: 't1',
      what: {
        kind: 'object',
        filter: { zone: 'battlefield', types: ['creature'], controller: 'triggerAttackedPlayer' },
      },
    },
  ],
  effect: {
    kind: 'sequence',
    effects: [
      { kind: 'tap', objects: { kind: 'target', id: 't1' } },
      { kind: 'goad', objects: { kind: 'target', id: 't1' } },
    ],
  },
};

describe('Karazikar, the Eye Tyrant on the stack', () => {
  test('the trigger is "whenever you attack a player"', () => {
    expect(triggerWording(KARAZIKAR.trigger, CTX)).toBe('Whenever you attack a player');
  });

  test('the target is a creature that player controls, and it is goaded too', () => {
    expect(triggerGist(KARAZIKAR, undefined)).toBe(
      'Tap target creature that player controls and goad it',
    );
  });
});
