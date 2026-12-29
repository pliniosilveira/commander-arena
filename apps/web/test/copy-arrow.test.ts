/** Which arrow a hovered copy asks for (`CopyArrow.tsx`). Views made up for the test (SYNTHETIC names), no engine. */
import type { GameView, ObjectView } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { copyPair } from '../src/ui/board/CopyArrow';

const permanent = (id: ObjectView['id'], patch: Partial<ObjectView> = {}) =>
  ({ id, name: 'SYNTHETIC Seraph', controller: 1, isToken: false, ...patch }) as ObjectView;
const copy = permanent('o1', { name: 'SYNTHETIC Mimic', controller: 0, copiedFrom: 'o2' });
const view = { battlefield: [copy, permanent('o2'), permanent('o3')] } as unknown as GameView;

describe('copyPair', () => {
  test('a hovered copy points at what it copied, or a permanent that shares its tile', () => {
    expect(copyPair(view, 'o1')).toEqual({ copy: 'o1', originals: ['o2', 'o3'] });
  });

  test('nothing hovered, another permanent, or an original that left: no arrow', () => {
    expect(copyPair(view, null)).toBeNull();
    expect(copyPair(view, 'o2')).toBeNull();
    expect(copyPair({ battlefield: [copy] } as unknown as GameView, 'o1')).toBeNull();
  });
});
