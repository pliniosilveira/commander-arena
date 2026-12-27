import type { Effect } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { triggerGist } from '../src/ui/decisions/ability-label';
import { addMode, modesDetail, modesHeading } from '../src/ui/decisions/modes-picker';

const gist = (effect: Effect) =>
  triggerGist(
    { kind: 'triggered', trigger: { kind: 'upkeep', whose: 'you' }, effect } as never,
    { types: ['enchantment'] } as never,
  );

describe('words of the graveyard cast permissions', () => {
  test('any spell, from your graveyard', () => {
    expect(gist({ kind: 'mayCastSpells', spells: {}, duration: 'untilEndOfTurn' })).toBe(
      'You may cast spells from your graveyard this turn',
    );
  });

  test('instants and sorceries from any graveyard', () => {
    expect(
      gist({
        kind: 'mayCastSpells',
        spells: { anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }] },
        duration: 'untilEndOfTurn',
        anyGraveyard: true,
        exileInstead: true,
      }),
    ).toBe(
      'Until end of turn, you may cast instant and sorcery spells from any graveyard; they are exiled instead of returning to one',
    );
  });
});

describe('pawprint modes in the dialog', () => {
  const d = {
    min: 0,
    max: 5,
    repeatable: true as const,
    modes: [1, 2, 3].map((n, index) => ({ index, text: '', legal: true, pawprints: n })),
  };

  test('the picks stop at the pawprints allowed, not at five picks', () => {
    expect(addMode(d, [2], 1)).toEqual([1, 2]);
    expect(addMode(d, [2, 1], 0)).toEqual([2, 1]);
    expect(addMode(d, [0, 0, 0, 0], 0)).toEqual([0, 0, 0, 0, 0]);
  });

  test('the heading and the detail speak of pawprints', () => {
    expect(modesHeading(d)).toBe(
      'Choose up to five {P} worth of modes. You may choose the same mode more than once.',
    );
    expect(modesDetail(d, [2, 0])).toBe('4 of 5 {P} used');
  });
});
