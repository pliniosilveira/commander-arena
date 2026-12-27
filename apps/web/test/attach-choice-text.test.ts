// The prompt of "attach any number of Auras and Equipment to it" (CR 701.3, 608.2d): the host is a permanent or a player.
import { describe, expect, test } from 'vitest';
import type { Index } from '../src/ui/decisions/lookup';
import { choosePermanentPrompt } from '../src/ui/decisions/permanents';

const index = new Map([
  ['s', { name: 'Ardenn' }],
  ['h', { name: 'Bears' }],
]) as unknown as Index;
const asked = (extra: object) =>
  ({
    purpose: 'attach',
    min: 0,
    max: 2,
    source: 's',
    legal: ['a'],
    ...extra,
  }) as unknown as Parameters<typeof choosePermanentPrompt>[0];

describe('the attach prompt', () => {
  test('names a permanent host, and a player host as "that player"', () => {
    expect(choosePermanentPrompt(asked({ subject: 'h' }), index)).toContain('to Bears');
    expect(choosePermanentPrompt(asked({ subjectPlayer: 1 }), index)).toContain('to that player');
  });
});
