// "Transmute {1}{U}{U}" (CR 702.53a) through the whole pipeline. The engine runs the keyword in packages/engine/test/scenario-xx-transmute.test.ts.
import { describe, expect, test } from 'vitest';
import { read, readAll } from './parser-p5-helpers';

describe('Transmute', () => {
  test('the keyword carries its mana cost', () => {
    const parsed = readAll('Transmute {1}{U}{U}', 'instant');
    expect(JSON.stringify(parsed.abilities)).toContain('"kind":"transmute"');
    expect(JSON.stringify(parsed.abilities)).toContain('"symbols":["1","U","U"]');
  });

  test.each(['Transmute', 'Transmute {X}', 'Transmute—Pay 2 life.'])(
    'another wording is dropped, never half read (SYNTHETIC): %s',
    (text) => {
      expect(read(text, 'instant').unparsed.length).toBeGreaterThan(0);
    },
  );
});
