// "If you would flip a coin, instead flip two coins and ignore one." (Krark's Thumb; CR 705.3, 614.1a), read through the whole pipeline.
import { describe, expect, test } from 'vitest';
import { read, readAll } from './parser-p5-helpers';

const TEXT = 'If you would flip a coin, instead flip two coins and ignore one.';

describe('the replacement of the coin flips of the controller', () => {
  test('the whole text is read', () => {
    expect(read(TEXT, 'artifact').unparsed).toEqual([]);
    expect(readAll(TEXT, 'artifact').abilities[0]).toMatchObject({
      kind: 'replacement',
      replacement: { kind: 'coinFlipTwice' },
    });
  });

  test('another number of coins is dropped, never half read', () => {
    expect(
      read('If you would flip a coin, instead flip three coins and ignore two.', 'artifact')
        .unparsed.length,
    ).toBeGreaterThan(0);
  });
});
