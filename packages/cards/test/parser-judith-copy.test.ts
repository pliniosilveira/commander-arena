// Copying spells, group of Judith (issue 948): "This spell can't be copied." and the copy lines that
// come with it (Display of Power, Choreographed Sparks, Spinerock Tyrant). CR 707.10; the rule number
// for "can't be copied" is unverified (the CR text is absent from this checkout).
import type { Ability } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { readAll, THIS } from './parser-p5-helpers';

const cantBeCopied: Ability = {
  kind: 'static',
  static: { kind: 'restriction', subject: THIS, restriction: 'cantBeCopied' },
};

describe('"This spell can\'t be copied."', () => {
  test('is a static ability of the spell itself', () => {
    const parsed = readAll("This spell can't be copied.\nDestroy target creature.", 'instant');
    expect(parsed.abilities).toEqual([cantBeCopied]);
    expect(parsed.spell?.effect?.kind).toBe('destroy');
  });

  test('on a creature it is "~ can\'t be copied."', () => {
    expect(readAll("~ can't be copied.", 'creature').abilities).toEqual([cantBeCopied]);
  });
});
