// Validation of `greatestManaValueAmong` (CR 202.3, 613.4c, 613.8; Glint Raker): "~ gets +X/+0, where X is the greatest mana value among artifacts you control" is a plain static
// +X/+X over battlefield permanents only. A node is executable (validateCard) only as the engine runs it.
import { describe, expect, test } from 'vitest';
import {
  type Ability,
  type CardDefinition,
  isFeatureSupported,
  type ObjectFilter,
  validateCard,
} from '../src/index';
import { singleFaceCard } from './dsl-helpers';

function creature(abilities: Ability[]): CardDefinition {
  return singleFaceCard({
    name: 'SYNTHETIC Validation Creature',
    manaCost: ['1'],
    types: ['creature'],
    colors: [],
    colorIdentity: [],
    power: 1,
    toughness: 1,
    oracleText: '',
    abilities,
  });
}

const gets = (filter: ObjectFilter): Ability => ({
  kind: 'static',
  static: {
    kind: 'modifyPt',
    subject: { kind: 'this' },
    power: { kind: 'greatestManaValueAmong', filter },
    toughness: 0,
  },
});
const messages = (card: CardDefinition) => validateCard(card).map((i) => i.message);

describe('the greatest mana value among permanents, in a static ability', () => {
  test('is a supported feature', () => {
    expect(isFeatureSupported('amount:greatestManaValueAmong')).toBe(true);
  });

  test('artifacts you control are valid', () => {
    expect(messages(creature([gets({ types: ['artifact'], controller: 'you' })]))).toEqual([]);
  });

  test('a zone other than the battlefield is refused', () => {
    expect(messages(creature([gets({ types: ['artifact'], zone: 'graveyard' })])).join()).toMatch(
      /only the mana value of permanents on the battlefield/,
    );
  });

  test('a filter that compares power is refused: it would depend on layer 7 itself (CR 613.8)', () => {
    expect(
      messages(
        creature([gets({ types: ['creature'], power: { cmp: 'atLeast', value: 2 } })]),
      ).join(),
    ).toMatch(/cannot compare power or toughness/);
  });

  test('a characteristic-defining ability may use it, on a card that prints * (CR 604.3, 208.2a; Dragon Man)', () => {
    const greatest = { kind: 'greatestManaValueAmong', filter: { types: ['artifact'] } } as never;
    const star = singleFaceCard({
      name: 'SYNTHETIC Star Creature',
      manaCost: ['1'],
      types: ['creature'],
      colors: [],
      colorIdentity: [],
      power: '*',
      toughness: '*',
      oracleText: '',
      abilities: [
        {
          kind: 'static',
          static: { kind: 'characteristicPt', power: greatest, toughness: greatest },
        },
      ],
    });
    expect(messages(star)).toEqual([]);
  });
});
