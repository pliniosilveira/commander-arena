// validateCard for the static `abilityCostIncrease` (Kopala, Warden of Waves; CR 601.2f, 602.2b) and the `retrace` grant of `grantKeywordFromManaCost` (Deeproot Historian; CR 702.81a):
// every valid shape is accepted; the shapes the engine does not run are refused.
import { describe, expect, test } from 'vitest';
import type { Ability } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import type { CardDefinition } from '../src/cards/definition';
import { singleFace } from '../src/cards/fixtures/helpers';

function creature(...abilities: readonly Ability[]): CardDefinition {
  return singleFace({
    name: 'SYNTHETIC Test Creature',
    manaCost: ['1'],
    types: ['creature'],
    subtypes: ['Merfolk'],
    colors: [],
    colorIdentity: [],
    power: 1,
    toughness: 1,
    oracleText: 'test',
    abilities,
  });
}

const messages = (def: CardDefinition) => validateCard(def).map((i) => i.message);

describe('abilityCostIncrease', () => {
  const increase = (over: object = {}): Ability => ({
    kind: 'static',
    static: {
      kind: 'abilityCostIncrease',
      activators: 'opponents',
      targeting: { subtypes: ['Merfolk'], controller: 'you' },
      amount: 2,
      ...over,
    } as never,
  });

  test('a kind of permanent its controller has, a positive number of generic mana', () => {
    expect(messages(creature(increase()))).toEqual([]);
  });

  test('a cost of nothing, or a fraction, is refused', () => {
    expect(messages(creature(increase({ amount: 0 }))).join('|')).toContain('positive integer');
    expect(messages(creature(increase({ amount: 1.5 }))).join('|')).toContain('positive integer');
  });

  test('only the opponents activate', () => {
    expect(messages(creature(increase({ activators: 'you' }))).join('|')).toContain('opponents');
  });

  test('the target is a permanent on the battlefield, with no zone of its own', () => {
    const graveyard = increase({ targeting: { subtypes: ['Merfolk'], zone: 'graveyard' } });
    expect(messages(creature(graveyard)).join('|')).toContain('without a zone of its own');
  });
});

describe('grantKeywordFromManaCost retrace', () => {
  const grant = (what: object): Ability => ({
    kind: 'static',
    static: { kind: 'grantKeywordFromManaCost', what, grant: { kind: 'retrace' } } as never,
  });

  test('the cards of the graveyard a filter names', () => {
    const what = { anyOf: [{ subtypes: ['Merfolk'] }, { subtypes: ['Druid'] }] };
    expect(messages(creature(grant(what)))).toEqual([]);
  });

  test('a filter with a zone of its own is refused', () => {
    expect(messages(creature(grant({ subtypes: ['Merfolk'], zone: 'hand' }))).join('|')).toContain(
      'no zone, controller, owner, stackKind or combat',
    );
  });
});
