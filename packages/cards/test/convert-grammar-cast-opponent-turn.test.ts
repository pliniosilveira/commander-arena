// "Whenever you cast a creature spell during an opponent's turn, tap up to one target creature" (deck support issue 178; CR 603.2, 601.2i, 500.1):
// the lowering, and the engine running it. The card name is SYNTHETIC; the Oracle text is the real wording of the ability.
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const watcher = parsed(
  'SYNTHETIC Parsed Sleepless',
  'Creature — Spirit',
  "Whenever you cast a creature spell during an opponent's turn, tap up to one target creature.",
  { manaCost: '{2}{U}', power: '2', toughness: '3', colors: ['U'] },
);

describe('the lowering', () => {
  test('is a cast trigger of your creature spells during an opponent turn', () => {
    expect(watcher.faces[0]?.abilities[0]).toMatchObject({
      kind: 'triggered',
      trigger: {
        kind: 'castSpell',
        by: 'you',
        duringTurn: 'opponent',
        filter: { types: ['creature'] },
      },
    });
  });

  test('"an opponent casts" is not read for an opponent turn', () => {
    expect(() =>
      parsed(
        'SYNTHETIC Parsed Wrong Caster',
        'Creature — Spirit',
        "Whenever an opponent casts a creature spell during an opponent's turn, tap up to one target creature.",
        { manaCost: '{2}{U}', power: '2', toughness: '3', colors: ['U'] },
      ),
    ).toThrow();
  });
});
