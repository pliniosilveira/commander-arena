// "Attach any number of Auras and Equipment to it" (CR 701.3, 608.2d): all to the agent's own permanent or an opponent player, none otherwise.
import type { GameView } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { chooseAttachments } from '../src/casual-attach-choice';

const view = {
  viewer: 0,
  battlefield: [
    { id: 'mine', controller: 0 },
    { id: 'theirs', controller: 1 },
  ],
} as unknown as GameView;
const asked = (extra: object) =>
  ({
    kind: 'choosePermanent',
    legal: ['a', 'b'],
    min: 0,
    max: 2,
    ...extra,
  }) as unknown as Parameters<typeof chooseAttachments>[1];

describe('the attachments the casual agent moves', () => {
  test.each([
    ['its own permanent', { subject: 'mine' }, ['a', 'b']],
    ["an opponent's permanent", { subject: 'theirs' }, []],
    ['an opponent player', { subjectPlayer: 2 }, ['a', 'b']],
    ['itself', { subjectPlayer: 0 }, []],
  ])('%s', (_, extra, objects) => {
    expect(chooseAttachments(view, asked(extra))).toEqual({ kind: 'choosePermanents', objects });
  });
});
