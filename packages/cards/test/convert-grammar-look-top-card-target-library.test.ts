import { describe, expect, it } from 'vitest';
import { parsed } from './convert-grammar-helpers';

// Real wording of Merfolk Observer ("When ~ enters, look at the top card of target opponent's library.") and the
// {1}{U} activation of Rootwater Mystic, as the rule reads them (CR 401.2, 701.20).
describe('look at the top card of target library', () => {
  it('reads an enters trigger that looks at one card of an opponent library', () => {
    const card = parsed(
      'Merfolk Observer',
      'Creature — Merfolk',
      "When ~ enters, look at the top card of target opponent's library.",
      { manaCost: '{1}{U}', power: '1', toughness: '1' },
    );
    expect(JSON.stringify(card)).toContain('"lookAtTop"');
    expect(JSON.stringify(card)).toContain('"max":0');
  });
  it('reads an activated ability on a target player library', () => {
    const card = parsed(
      'Rootwater Mystic',
      'Creature — Merfolk Wizard',
      "{1}{U}: Look at the top card of target player's library.",
      { manaCost: '{1}{U}', power: '1', toughness: '1' },
    );
    expect(JSON.stringify(card)).toContain('"lookAtTop"');
  });
});
