import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { glyphOf } from '../src/ui/mana';

// Every glyph class the app picks must exist in the font's stylesheet, or the symbol is blank.
const css = readFileSync(
  new URL('../node_modules/mana-font/css/mana.css', import.meta.url),
  'utf8',
);
const has = (glyph: string): boolean => css.includes(`.ms-${glyph}::before`);

describe('mana glyphs', () => {
  it('maps each symbol kind to a class the font defines', () => {
    const symbols = [
      'W',
      'U',
      'B',
      'R',
      'G',
      'C',
      'S',
      'X',
      '0',
      '1',
      '7',
      '16',
      '20',
      'W/U',
      'U/B',
      'B/R',
      'B/G',
      'R/W',
      'R/G',
      'G/W',
      'G/U',
      'W/B',
      'U/R',
      '2/W',
      '2/U',
      '2/B',
      '2/R',
      '2/G',
      'C/W',
      'C/G',
      'W/P',
      'U/P',
      'B/P',
      'R/P',
      'G/P',
      'W/U/P',
      'G/U/P',
      'U/R/P',
    ];
    for (const symbol of symbols) {
      const glyph = glyphOf(symbol);
      expect(glyph, symbol).not.toBeNull();
      expect(has(glyph ?? ''), `${symbol} -> ms-${glyph}`).toBe(true);
    }
  });

  it('leaves a symbol without a glyph to the text circle', () => {
    expect(glyphOf('21')).toBeNull();
    expect(glyphOf('1000000')).toBeNull();
    expect(glyphOf('Q')).toBeNull();
  });
});
