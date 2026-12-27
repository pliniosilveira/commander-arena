import type { Effect } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { triggerGist } from '../src/ui/decisions/ability-label';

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
