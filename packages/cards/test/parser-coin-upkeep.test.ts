// Karplusan Minotaur wording (CR 702.24a, 705.2, 603.3d), read through the whole pipeline. SYNTHETIC test text.
import { describe, expect, test } from 'vitest';
import { read, readAll } from './parser-p5-helpers';

const TEXT =
  "Cumulative upkeep—Flip a coin.\nWhenever you win a coin flip, ~ deals 1 damage to any target.\nWhenever you lose a coin flip, ~ deals 1 damage to any target of an opponent's choice.";

describe('cumulative upkeep with a coin flip', () => {
  test('the whole text is read', () => {
    expect(read(TEXT, 'creature').unparsed).toEqual([]);
    const { abilities } = readAll(TEXT, 'creature');
    expect(abilities[0]).toMatchObject({
      kind: 'keyword',
      keyword: { kind: 'cumulativeUpkeep', cost: [], flipCoin: true },
    });
    expect(abilities[1]).toMatchObject({ kind: 'triggered', trigger: { kind: 'winsCoinFlip' } });
    expect(abilities[2]).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'winsCoinFlip', lost: true },
      targets: [{ chosenBy: 'opponent' }],
    });
  });

  test('another cost word is dropped, never half read', () => {
    expect(read('Cumulative upkeep—Flip two coins.', 'creature').unparsed.length).toBeGreaterThan(
      0,
    );
  });
});
