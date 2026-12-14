// The primitives added for the top 500 trigger cards, as the validator and the checker of supported features read them: `countersDouble` with no kind of counter (every kind doubled,
// CR 614.1a, 122.6), `unlessPays.xAmount` ("pays {X}, where X is this creature's power", CR 107.3, 118.12a) and `lookAtTop` that may keep no card on top ("up to one", CR 401.2).
// The play of each is in packages/cards/test/convert-top500-triggers.test.ts with the real card text. SYNTHETIC cards.
import { describe, expect, test } from 'vitest';
import type { Ability, Effect } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import { singleFace } from '../src/cards/fixtures/helpers';

const card = (abilities: readonly Ability[], types: readonly ('enchantment' | 'creature')[]) =>
  singleFace({
    name: 'SYNTHETIC Shape',
    manaCost: ['G'],
    types: [...types],
    colors: ['G'],
    colorIdentity: ['G'],
    oracleText: 'test',
    ...(types.includes('creature') ? { power: 1, toughness: 1 } : {}),
    abilities,
  });

const whenever = (effect: Effect): Ability => ({
  kind: 'triggered',
  trigger: { kind: 'step', step: 'upkeep', whose: 'you' },
  effect,
});

describe('countersDouble with no kind of counter', () => {
  const double = (counter?: string): Ability => ({
    kind: 'replacement',
    replacement: {
      kind: 'countersDouble',
      what: { controller: 'you' },
      ...(counter === undefined ? {} : { counter }),
    },
  });
  test('is valid; a kind that is an empty name is not', () => {
    expect(validateCard(card([double()], ['enchantment']))).toEqual([]);
    expect(validateCard(card([double('+1/+1')], ['enchantment']))).toEqual([]);
    expect(validateCard(card([double('')], ['enchantment']))).not.toEqual([]);
  });
});

describe('unlessPays with xAmount', () => {
  const pays = (
    extra: Record<string, unknown>,
    cost: readonly { kind: 'mana'; symbols: string[] }[],
  ) =>
    whenever({
      kind: 'unlessPays',
      player: { kind: 'you' },
      cost,
      effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
      xAmount: { kind: 'powerOf', of: { kind: 'this' } },
      ...extra,
    } as Effect);
  test('a mana cost of {X} is valid', () => {
    expect(
      validateCard(card([pays({}, [{ kind: 'mana', symbols: ['X'] }])], ['creature'])),
    ).toEqual([]);
  });
  test('a cost with other symbols, or with a count of the hand too, is not', () => {
    expect(
      validateCard(card([pays({}, [{ kind: 'mana', symbols: ['1'] }])], ['creature'])),
    ).not.toEqual([]);
    expect(
      validateCard(
        card([pays({ xIsHandSize: true }, [{ kind: 'mana', symbols: ['X'] }])], ['creature']),
      ),
    ).not.toEqual([]);
  });
});

describe('lookAtTop that keeps up to one card on top', () => {
  const look = (take: Record<string, unknown>): Ability =>
    whenever({
      kind: 'lookAtTop',
      count: 3,
      take: { filter: {}, max: 1, to: 'top', hidden: true, ...take },
      rest: 'bottomRandom',
    } as Effect);
  test('no min is valid (up to one) and so is a min of 1; a min of 2 or a card kind that is not hidden is not', () => {
    expect(validateCard(card([look({})], ['enchantment']))).toEqual([]);
    expect(validateCard(card([look({ min: 1 })], ['enchantment']))).toEqual([]);
    expect(validateCard(card([look({ min: 2 })], ['enchantment']))).not.toEqual([]);
    expect(validateCard(card([look({ hidden: undefined })], ['enchantment']))).not.toEqual([]);
  });
});
