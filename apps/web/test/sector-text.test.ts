import type { ObjectView } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { sectorBadge } from '../src/game/sector-text';

describe('sectorBadge', () => {
  test('names the sector, and nothing for a permanent in none', () => {
    expect(sectorBadge({ sector: 'gamma' } as ObjectView)).toEqual({
      text: 'γ Gamma',
      words: 'in the gamma sector',
    });
    expect(sectorBadge({} as ObjectView)).toBeNull();
  });
});
