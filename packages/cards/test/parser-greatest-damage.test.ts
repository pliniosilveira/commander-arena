// `greatestDamageThisTurn` (Impact Resonance, CR 120.3, 601.2d): "where X is the greatest amount of damage dealt by a source to a permanent or player this turn" as the total of a
// divided damage (run in packages/engine/test/scenario-xx-greatest-damage-this-turn.test.ts).
import { describe, expect, test } from 'vitest';
import { readAll } from './parser-p5-helpers';

describe('"the greatest amount of damage dealt by a source to a permanent or player this turn"', () => {
  test('Impact Resonance: the divided total', () => {
    const card = readAll(
      '~ deals X damage divided as you choose among any number of target creatures, where X is the greatest amount of damage dealt by a source to a permanent or player this turn.',
      'instant',
    );
    expect(card.unparsed ?? []).toEqual([]);
    expect(JSON.stringify(card)).toContain('"divide":{"total":{"kind":"greatestDamageThisTurn"}}');
  });
});
