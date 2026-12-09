// validateCard for the effects of Kang Prime and Doom's Time Platform (CR 701.13, 702.62a): `exileUntilFound` with `onlyFound` (only the card found is "that card", the others stay exiled)
// and a permanent `grantKeyword` of suspend (given to a card in exile, with no number or cost of its own). The valid shapes are accepted; the others are refused.
import { describe, expect, test } from 'vitest';
import type { Ability, Effect } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import type { CardDefinition } from '../src/cards/definition';
import { singleFace } from '../src/cards/fixtures/helpers';

function permanent(effect: Effect): CardDefinition {
  const trigger: Ability = {
    kind: 'triggered',
    trigger: { kind: 'attacks', what: { kind: 'this' } },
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
    filter: { notTypes: ['land'] },
    onlyFound: true,
    ...over,
  }) as never;

const grant = (keyword: object, duration: string = 'permanent'): Effect =>
  ({
    kind: 'grantKeyword',
    objects: { kind: 'moved' },
    keyword,
    duration,
  }) as never;

const sequenced = (...effects: Effect[]): Effect => ({ kind: 'sequence', effects });

describe('exileUntilFound onlyFound', () => {
  test('is accepted, and what it exiled can be given counters and suspend', () => {
    expect(
      messages(
        sequenced(
          exileUntil(),
          { kind: 'addCounters', objects: { kind: 'moved' }, counter: 'time', count: 2 },
          grant({ kind: 'suspend', count: 0, cost: [] }),
        ),
      ),
    ).toEqual([]);
  });

  test('does not go with the outcome or the rest on the bottom', () => {
    expect(messages(exileUntil({ restToBottom: true })).join('|')).toContain('onlyFound');
    expect(
      messages(exileUntil({ outcome: { found: 'battlefield', rest: 'bottomRandom' } })).join('|'),
    ).toContain('onlyFound');
  });

  test('is true or absent', () => {
    expect(messages(exileUntil({ onlyFound: false })).join('|')).toContain('onlyFound');
  });
});

describe('grantKeyword of suspend', () => {
  test('has no end, no number and no cost', () => {
    expect(
      messages(grant({ kind: 'suspend', count: 0, cost: [] }, 'untilEndOfTurn')).join('|'),
    ).toContain('granted suspend');
    expect(messages(grant({ kind: 'suspend', count: 3, cost: [] })).join('|')).toContain(
      'granted suspend',
    );
    expect(
      messages(grant({ kind: 'suspend', count: 0, cost: [{ kind: 'mana', symbols: ['R'] }] })).join(
        '|',
      ),
    ).toContain('granted suspend');
  });

  test('another keyword with parameters is still refused', () => {
    expect(messages(grant({ kind: 'cycling', cost: [] })).join('|')).toContain(
      'only keywords without parameters',
    );
  });
});
