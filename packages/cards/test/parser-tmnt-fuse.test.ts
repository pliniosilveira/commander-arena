// Double Jump // Flying Kick (real card of the golden corpus): the engine's Fuse casts both halves, and the one text gap of the card,
// "Until end of turn, it has base power and toughness 5/5.", reads as the engine's set power and toughness (CR 613.4b).
import { describe, expect, test } from 'vitest';

import { dropped, readAll } from './parser-p5-helpers';

const COUNTER = 'Put a flying counter on target creature you control.';

describe('Until end of turn, it has base power and toughness N/N', () => {
  test('is the set power and toughness of the permanent the line before named', () => {
    const parsed = readAll(`${COUNTER} Until end of turn, it has base power and toughness 5/5.`);
    expect(JSON.stringify(parsed.spell)).toContain('"kind":"setPt"');
  });

  test.each([
    'Until your next turn, it has base power and toughness 5/5.',
    'Until end of turn, it has base power and toughness X/X.',
    'Until end of turn, it has base power and toughness 5/5 and draws a card.',
  ])('%s is not read', (line) => {
    expect(dropped(`${COUNTER} ${line}`).text).toContain('base power and toughness');
  });
});
