// Validation of `search.handOrGraveyard` (CR 608.2d, 701.23; Dina's Guidance): "Search your library for a creature card, reveal it, put it into your hand or graveyard, then shuffle."
// The search is yours, finds one card, has the hand as its only destination and nothing of the other search options. Cards are SYNTHETIC, defined here.
import { describe, expect, test } from 'vitest';
import { type Ability, type CardDefinition, type Effect, validateCard } from '../src/index';
import { singleFaceCard } from './dsl-helpers';

const search = (extra: Partial<Extract<Effect, { kind: 'search' }>> = {}): Effect => ({
  kind: 'search',
  player: { kind: 'you' },
  filter: { types: ['creature'] },
  max: 1,
  destinations: [{ zone: 'hand', count: 1 }],
  handOrGraveyard: true,
  reveal: true,
  shuffle: true,
  ...extra,
});

function card(effect: Effect): CardDefinition {
  const ability: Ability = { kind: 'activated', cost: [{ kind: 'tap' }], effect };
  return singleFaceCard({
    name: 'SYNTHETIC Guidance Probe',
    manaCost: ['1', 'B'],
    types: ['creature'],
    colors: ['B'],
    colorIdentity: ['B'],
    oracleText: '',
    abilities: [ability],
    power: 1,
    toughness: 1,
  });
}

const messages = (effect: Effect) => validateCard(card(effect)).map((i) => i.message);

describe('search.handOrGraveyard', () => {
  test('a search for one card of yours into the hand, revealed and shuffled, is valid', () => {
    expect(messages(search())).toEqual([]);
  });

  test.each([
    ['another player searching', { player: { kind: 'eachOpponent' } } as const],
    ['a destination that is not the hand', { destinations: [{ zone: 'graveyard', count: 1 }] }],
    ['more than one card', { max: 2, destinations: [{ zone: 'hand', count: 2 }] }],
    ['a "may" search', { optional: true } as const],
    [
      'a mayPut',
      {
        mayPut: {
          condition: {
            kind: 'amountIs',
            amount: { kind: 'opponentsWithMore', stat: 'lands' },
            compare: { cmp: 'atLeast', value: 1 },
          },
        },
      } as const,
    ],
    ['several zones', { zones: ['graveyard', 'library'] } as const],
  ] satisfies [string, Partial<Extract<Effect, { kind: 'search' }>>][])(
    '%s is refused',
    (_name, extra) => {
      expect(messages(search(extra)).join(' ')).toContain('into the hand or the graveyard');
    },
  );

  test('a flag that is not true is refused', () => {
    expect(messages(search({ handOrGraveyard: false as unknown as true })).join(' ')).toContain(
      'handOrGraveyard must be true',
    );
  });
});
