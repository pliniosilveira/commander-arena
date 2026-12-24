import { describe, expect, test } from 'vitest';
import { matchesDeckSearch } from '../src/ui/screens/menu-model';

const deck = {
  name: 'Tyranid Swarm',
  commander: 'The Swarmlord',
  set: 'Warhammer 40,000 Commander',
};

describe('the deck search', () => {
  test('matches the name, the commander and the set, ignoring case', () => {
    expect(matchesDeckSearch(deck, 'tyranid')).toBe(true);
    expect(matchesDeckSearch(deck, 'SWARMLORD')).toBe(true);
    expect(matchesDeckSearch(deck, ' warhammer ')).toBe(true);
    expect(matchesDeckSearch(deck, 'phyrexia')).toBe(false);
  });

  test('an empty search matches every deck, and a deck without a set still matches by name', () => {
    expect(matchesDeckSearch(deck, '   ')).toBe(true);
    expect(matchesDeckSearch({ name: 'Mine', commander: '' }, 'mine')).toBe(true);
    expect(matchesDeckSearch({ name: 'Mine', commander: '' }, 'warhammer')).toBe(false);
  });
});
