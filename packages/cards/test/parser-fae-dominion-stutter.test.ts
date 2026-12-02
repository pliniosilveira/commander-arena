// Fae Dominion (issue 138): "counter target spell unless its controller pays {2} plus an additional {1} for each Faerie you control" (CR 118.12a, 608.2c). SYNTHETIC names, real wording.
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const TEXT =
  'Counter target spell unless its controller pays {2} plus an additional {1} for each Faerie you control.';

describe('counter unless its controller pays a fixed cost plus a counted amount', () => {
  test('the engine node holds the fixed generic cost and the count', () => {
    const def = parsed('SYNTHETIC Stutter', 'Instant', TEXT, { manaCost: '{U}' });
    expect(def.faces[0]?.spell?.effect).toEqual({
      kind: 'counterUnlessPays',
      objects: { kind: 'target', id: 't1' },
      cost: [{ kind: 'mana', symbols: ['2'] }],
      genericAmount: {
        kind: 'countOf',
        filter: { subtypes: ['Faerie'], controller: 'you' },
      },
    });
  });

  test.each([
    TEXT.replace('{2} plus', '{U} plus'),
    TEXT.replace('additional {1}', 'additional {2}'),
    TEXT.replace(' for each Faerie you control', ''),
    TEXT.replace('its controller', 'that player'),
  ])('a near miss is not read: %s', (text) => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Stutter',
        manaCost: '{U}',
        typeLine: 'Instant',
        oracleText: text,
      }),
    );
    expect(imported.support.status).toBe('unsupported');
  });
});
