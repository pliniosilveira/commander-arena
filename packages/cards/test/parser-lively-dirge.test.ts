// Lively Dirge (spree sorcery): the second mode returns "up to two creature cards with total mana value 4 or less from your graveyard to the battlefield"
// (CR 202.3, 608.2d, 700.2h, 702.172a); run in packages/engine/test/scenario-xx-up-to-total-mana-value-choice.test.ts. Oracle text as in the support request of issue 1014.
import { describe, expect, test } from 'vitest';
import { readAll } from './parser-p5-helpers';

const REAL =
  'Spree\n• {1} — Search your library for a card, put it into your graveyard, then shuffle.\n• {2} — Return up to two creature cards with total mana value 4 or less from your graveyard to the battlefield.';

describe('Lively Dirge', () => {
  test('reads both modes, the second with a count and a total mana value limit', () => {
    const read = readAll(REAL, 'sorcery');
    const json = JSON.stringify(read);
    expect(read.abilities.length + (read.spell === undefined ? 0 : 1)).toBeGreaterThan(0);
    expect(json).toContain('"totalManaValueAtMost":4');
    expect(json).toContain('"count":2');
    expect(json).toContain('"kind":"search"');
  });
});
