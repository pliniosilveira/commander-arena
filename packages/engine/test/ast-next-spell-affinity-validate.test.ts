// Validation of `nextSpellModifier.affinity` ("The next spell you cast this turn has affinity for artifacts", CR 702.41a): it counts what the caster controls, so the filter names no
// controller and no zone. A spell with only that change is valid (it is a reduction by itself).
import { describe, expect, test } from 'vitest';
import type { Effect, ObjectFilter } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import { singleFace } from '../src/cards/fixtures/helpers';

const spell = (affinity: ObjectFilter) =>
  singleFace({
    name: 'SYNTHETIC Affinity Granter',
    manaCost: ['1'],
    types: ['sorcery'],
    colors: [],
    colorIdentity: [],
    oracleText: 'The next spell you cast this turn has affinity for artifacts.',
    spell: { effect: { kind: 'nextSpellModifier', spells: {}, affinity } as Effect },
  });

describe('nextSpellModifier.affinity (CR 702.41a)', () => {
  test('a filter of artifacts alone is valid', () => {
    expect(validateCard(spell({ types: ['artifact'] }))).toEqual([]);
  });

  test('a controller or a zone is refused: affinity counts what the caster controls', () => {
    expect(
      validateCard(spell({ types: ['artifact'], controller: 'opponent' })).length,
    ).toBeGreaterThan(0);
    expect(validateCard(spell({ types: ['artifact'], zone: 'graveyard' })).length).toBeGreaterThan(
      0,
    );
  });
});
