// The single-card templates of the From Cute to Brute deck, group D: what the grammar writes for the real Oracle wordings (names replaced by ~) of Hagra Mauling, Guardian Project,
// Treasure Map, Hadana's Climb, Azor's Gateway and Shaile // Embrose. The near misses must stay unread.
import { describe, expect, test } from 'vitest';
import { dropped, type FaceType, readAll } from './parser-p5-helpers';

const abilities = (text: string, type: FaceType = 'creature', subtypes: readonly string[] = []) =>
  readAll(text, type, subtypes).abilities;

describe('Hagra Mauling', () => {
  test('"~ costs {1} less to cast if an opponent controls no basic lands."', () => {
    expect(
      abilities('~ costs {1} less to cast if an opponent controls no basic lands.', 'instant'),
    ).toEqual([
      {
        kind: 'static',
        static: { kind: 'costReduction', spells: { kind: 'this' }, amount: 1 },
        condition: {
          kind: 'opponentControlsNone',
          filter: { types: ['land'], supertypes: ['basic'] },
        },
      },
    ]);
  });

  test('near misses are not read', () => {
    for (const text of [
      '~ costs {1} less to cast if an opponent controls no basic land.',
      '~ costs {1} less to cast if an opponent controls no basic lands you control.',
    ]) {
      expect(dropped(text, 'instant')).toBeDefined();
    }
  });
});
