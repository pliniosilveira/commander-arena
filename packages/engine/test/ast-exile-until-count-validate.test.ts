// validateCard for `exileUntilFound` with `count` (Auspicious Starrix: "exile cards from the top of your library until you exile X permanent cards", CR 701.13, 107.3c): the count goes
// with `onlyFound` (only the cards found are "those cards") and with nothing else that says where the cards go.
import { describe, expect, test } from 'vitest';
import type { Ability, Effect } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import type { CardDefinition } from '../src/cards/definition';
import { singleFace } from '../src/cards/fixtures/helpers';

function permanent(effect: Effect): CardDefinition {
  const trigger: Ability = {
    kind: 'triggered',
    trigger: { kind: 'mutates', what: { kind: 'this' } },
    effect,
  };
  return singleFace({
    name: 'SYNTHETIC Test Creature',
    manaCost: ['1'],
    types: ['creature'],
    subtypes: ['Human'],
    colors: [],
    colorIdentity: [],
    power: 1,
    toughness: 1,
    oracleText: 'test',
    abilities: [trigger],
  });
}

const messages = (effect: Effect) => validateCard(permanent(effect)).map((i) => i.message);

const exileUntil = (over: object = {}): Effect =>
  ({
    kind: 'exileUntilFound',
    players: { kind: 'you' },
    filter: { notTypes: ['instant', 'sorcery'] },
    count: { kind: 'timesMutated' },
    onlyFound: true,
    ...over,
  }) as never;

describe('exileUntilFound count', () => {
  test('is accepted with onlyFound, and what it exiled can be put onto the battlefield', () => {
    expect(
      messages({
        kind: 'sequence',
        effects: [
          exileUntil(),
          { kind: 'moveToZone', objects: { kind: 'moved' }, to: 'battlefield', controller: 'you' },
        ],
      }),
    ).toEqual([]);
  });

  test('a number is a count too', () => {
    expect(messages(exileUntil({ count: 2 }))).toEqual([]);
  });

  test('needs onlyFound', () => {
    expect(messages(exileUntil({ onlyFound: undefined })).join('|')).toContain('count');
  });

  test('does not go with the outcome, the rest on the bottom or a total mana value', () => {
    expect(
      messages(
        exileUntil({ outcome: { found: 'battlefield', rest: 'bottomRandom' }, onlyFound: true }),
      ).join('|'),
    ).toContain('count');
    expect(messages(exileUntil({ restToBottom: true })).join('|')).toContain('count');
    expect(messages(exileUntil({ filter: {}, totalManaValue: 4 })).join('|')).toContain('count');
  });
});
