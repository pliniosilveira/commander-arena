// "Fortify {3}" (CR 702.67a, unverified) through the whole pipeline. The engine runs the keyword in packages/engine/test/scenario-xx-fortification.test.ts.
import { describe, expect, test } from 'vitest';
import { read, readAll } from './parser-p5-helpers';

describe('Fortify', () => {
  test('the keyword carries its mana cost', () => {
    const parsed = readAll('Fortify {3}', 'artifact');
    expect(JSON.stringify(parsed.abilities)).toContain('"kind":"fortify"');
    expect(JSON.stringify(parsed.abilities)).toContain('"symbols":["3"]');
  });

  test.each(['Fortify', 'Fortify {X}', 'Fortify—Pay 2 life.'])(
    'another wording is dropped, never half read (SYNTHETIC): %s',
    (text) => {
      expect(read(text, 'artifact').unparsed.length).toBeGreaterThan(0);
    },
  );
});
