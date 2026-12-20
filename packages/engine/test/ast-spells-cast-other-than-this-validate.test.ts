// validateCard for `spellsCastThisTurn` with `otherThanThis` ("if you've cast another spell this turn": Focus the Mind, Sage of the Skies; CR 601.2f, 601.2i, 603.4):
// the flag is `true` or absent, and it is not read with `opponent` (the source spell is the controller's own).
import { describe, expect, test } from 'vitest';
import type { Ability } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import type { CardDefinition } from '../src/cards/definition';
import { singleFace } from '../src/cards/fixtures/helpers';

function instant(...abilities: readonly Ability[]): CardDefinition {
  return singleFace({
    name: 'SYNTHETIC Test Instant',
    manaCost: ['4', 'U'],
    types: ['instant'],
    subtypes: [],
    colors: ['U'],
    colorIdentity: ['U'],
    power: null,
    toughness: null,
    oracleText: 'test',
    abilities,
    spell: { effect: { kind: 'draw', player: { kind: 'you' }, count: 1 } },
  } as never);
}

const reduction = (condition: object): Ability =>
  ({
    kind: 'static',
    static: { kind: 'costReduction', spells: { kind: 'this' }, amount: 2 },
    condition: { kind: 'spellsCastThisTurn', atLeast: 1, ...condition },
  }) as never;

const messages = (def: CardDefinition) => validateCard(def).map((i) => i.message);

describe('spellsCastThisTurn otherThanThis', () => {
  test('"another spell" is accepted', () => {
    expect(messages(instant(reduction({ otherThanThis: true })))).toEqual([]);
  });

  test('a value other than true is refused', () => {
    expect(messages(instant(reduction({ otherThanThis: false })))).toContain(
      'otherThanThis must be true when present',
    );
  });

  test('not with opponent', () => {
    expect(messages(instant(reduction({ otherThanThis: true, opponent: true })))).toContain(
      'otherThanThis is not read with opponent',
    );
  });
});
