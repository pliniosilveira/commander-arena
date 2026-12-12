// "Outlast {W}" (CR 702.107a) through the whole pipeline. The engine runs the keyword in packages/engine/test/scenario-xx-outlast.test.ts.
import { describe, expect, test } from 'vitest';
import { read, readAll } from './parser-p5-helpers';

describe('Outlast', () => {
  test('the keyword carries its mana cost', () => {
    const parsed = readAll('Outlast {W}', 'creature');
    expect(JSON.stringify(parsed.abilities)).toContain('"kind":"outlast"');
    expect(JSON.stringify(parsed.abilities)).toContain('"symbols":["W"]');
  });

  test.each(['Outlast', 'Outlast {X}', 'Outlast—Pay 2 life.'])(
    'another wording is dropped, never half read (SYNTHETIC): %s',
    (text) => {
      expect(read(text, 'creature').unparsed.length).toBeGreaterThan(0);
    },
  );
});
