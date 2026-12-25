// Guard (CR 614.1): a permanent that would become tapped may be one Illusionary Mask cast face down, which is turned face up instead. Every rules file that reports a
// permanent tapped (`kind: 'tapped'`) has to ask `rules/masked.ts` before it taps.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const RULES = new URL('../src/rules/', import.meta.url);

describe('tapping asks the masked creatures first', () => {
  test('every file that emits a tapped event calls unmaskBeforeTap', () => {
    const files = readdirSync(RULES).filter((f) => f.endsWith('.ts'));
    const taps = files.filter((f) =>
      /kind: 'tapped',/.test(readFileSync(new URL(f, RULES), 'utf8')),
    );
    expect(taps.length).toBeGreaterThan(5);
    expect(
      taps.filter((f) => !readFileSync(new URL(f, RULES), 'utf8').includes('unmaskBeforeTap(')),
    ).toEqual([]);
  });
});
