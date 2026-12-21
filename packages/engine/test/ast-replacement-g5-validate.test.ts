// Validation of the replacement effects `lifeLossDouble` (Bloodletter of Aclazotz, CR 614.1a) and `tokensInstead` in `triple` mode (Ojer Taq, Deepest Foundation, CR 614.1a, 614.5), and
// that `shuffleIntoLibraryInsteadOfGraveyard` (Blightsteel Colossus, CR 614.1a, 614.6) is a face ability with no parameters. Cards are SYNTHETIC, defined here.
import { describe, expect, test } from 'vitest';
import { type Ability, validateCard } from '../src/index';
import { singleFaceCard } from './dsl-helpers';

const card = (abilities: readonly Ability[]) =>
  singleFaceCard({
    name: 'SYNTHETIC Replacement Probe',
    manaCost: ['1'],
    types: ['enchantment'],
    colors: [],
    colorIdentity: [],
    oracleText: '',
    abilities,
  });

const messages = (replacement: unknown) =>
  validateCard(card([{ kind: 'replacement', replacement } as unknown as Ability])).map(
    (i) => i.message,
  );

describe('lifeLossDouble (CR 614.1a)', () => {
  test('the life the opponents lose during your turn is well formed', () => {
    expect(messages({ kind: 'lifeLossDouble', players: 'opponents', during: 'yourTurn' })).toEqual(
      [],
    );
  });

  test('no other group of players and no other time', () => {
    const found = messages({ kind: 'lifeLossDouble', players: 'players', during: 'yourTurn' });
    expect(found.some((m) => m.includes('players must be opponents'))).toBe(true);
    const timed = messages({ kind: 'lifeLossDouble', players: 'opponents', during: 'always' });
    expect(timed.some((m) => m.includes('during must be yourTurn'))).toBe(true);
  });
});

describe('tokensInstead in triple mode (CR 614.1a, 614.5)', () => {
  test('creature tokens made three times over are well formed', () => {
    expect(
      messages({
        kind: 'tokensInstead',
        what: { token: true, types: ['creature'] },
        mode: 'triple',
      }),
    ).toEqual([]);
  });

  test('it makes no token of its own', () => {
    const found = messages({
      kind: 'tokensInstead',
      what: { token: true },
      mode: 'triple',
      token: { kind: 'preset', preset: 'treasure' },
    });
    expect(found.some((m) => m.includes('makes no token of its own'))).toBe(true);
  });
});

describe('shuffleIntoLibraryInsteadOfGraveyard (CR 614.1a, 614.6)', () => {
  test('a replacement of the object itself is well formed', () => {
    expect(messages({ kind: 'shuffleIntoLibraryInsteadOfGraveyard' })).toEqual([]);
  });
});
