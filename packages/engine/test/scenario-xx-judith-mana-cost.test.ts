// `playerSpellsCostLess` with an amount read as the effect resolves (Rowan, Scion of War, CR 601.2f, 118.7a, 608.2h), as a SYNTHETIC node written by hand. The cards package plays the real text.
import { describe, expect, test } from 'vitest';
import type { Amount, Effect } from '../src/ast/types';
import { singleFace } from '../src/cards/fixtures/helpers';
import { validateCard } from '../src/index';

const reduction = (amount: Amount): Effect => ({
  kind: 'playerSpellsCostLess',
  player: { kind: 'you' },
  spells: { anyOf: [{ colors: ['B'] }, { colors: ['R'] }] },
  amount,
  duration: 'endOfTurn',
});

const card = (amount: Amount) =>
  singleFace({
    name: 'SYNTHETIC Judith Mana Cost',
    manaCost: ['1', 'B', 'R'],
    types: ['sorcery'],
    colors: ['B', 'R'],
    colorIdentity: ['B', 'R'],
    oracleText: 'SYNTHETIC',
    spell: { effect: reduction(amount) },
  });

describe('the amount of playerSpellsCostLess', () => {
  test('a number or a valid amount is accepted', () => {
    expect(validateCard(card(2))).toEqual([]);
    expect(validateCard(card({ kind: 'controllerLifeLostThisTurn' }))).toEqual([]);
  });

  test('a number must still be a whole number of at least 1, and an amount a valid one', () => {
    expect(
      validateCard(card(0))
        .map((i) => i.message)
        .join(),
    ).toMatch(/whole number/);
    expect(
      validateCard(card(1.5))
        .map((i) => i.message)
        .join(),
    ).toMatch(/whole number/);
    expect(validateCard(card({ kind: 'half', of: 'nonsense' } as unknown as Amount))).not.toEqual(
      [],
    );
  });
});
