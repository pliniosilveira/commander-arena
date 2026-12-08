// `entersAsCopy.addActivated` (Machine God's Effigy, CR 707.9b) and `createToken` `copyOf.setName` (Mishra, Eminent One, CR 707.9a) are checked by `validateCard`. The cards are SYNTHETIC shapes
// built from a fixture, not real cards.
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';

const base = syntheticCard('SYNTHETIC Cursed Looking Glass');
const face = base.faces[0];
if (face === undefined) throw new Error('no face');
const withAbilities = (abilities: unknown[]) =>
  ({ ...base, faces: [{ ...face, abilities }] }) as never;

const entersAsCopy = (extra: Record<string, unknown>) => ({
  kind: 'replacement',
  replacement: {
    kind: 'entersAsCopy',
    what: { types: ['creature'] },
    duration: 'permanent',
    ...extra,
  },
});
const tapForBlue = {
  kind: 'mana',
  cost: [{ kind: 'tap' }],
  produces: { kind: 'fixed', mana: [{ color: 'U', count: 1 }] },
};
const goaded = {
  kind: 'static',
  static: {
    kind: 'goaded',
    subject: { kind: 'filter', other: true, filter: { types: ['creature'] } },
  },
};

describe('entersAsCopy.addActivated (CR 707.9b)', () => {
  test('an empty list, a non-list and an ability that is not activated or mana are refused', () => {
    for (const bad of [[], tapForBlue, [goaded]]) {
      expect(
        validateCard(withAbilities([entersAsCopy({ addActivated: bad })])).length,
        JSON.stringify(bad),
      ).toBeGreaterThan(0);
    }
  });
});

describe('createToken copyOf.setName (CR 707.9a)', () => {
  const copyWithName = (name: unknown) => ({
    kind: 'triggered',
    trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
    effect: {
      kind: 'createToken',
      count: 1,
      token: { kind: 'copyOf', object: { kind: 'this' }, setName: name },
    },
  });
  test('a name is valid, an empty name and a non-string are refused', () => {
    expect(validateCard(withAbilities([copyWithName("Mishra's Warform")]))).toEqual([]);
    for (const bad of ['', 3]) {
      expect(
        validateCard(withAbilities([copyWithName(bad)])).length,
        JSON.stringify(bad),
      ).toBeGreaterThan(0);
    }
  });
});
