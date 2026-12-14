// What validateCard says about a chapter that gives its Saga an ability for good (Urza's Saga) and about the filter "with mana cost {0} or {1}" (CR 202.1, 107.4a, 611.2a, 613.1f):
// a mana, an activated and a triggered ability may be given with no duration, a static ability only of the few kinds the engine reads from the abilities an object has; a mana cost
// is a non-empty list of costs of valid mana symbols. Cards are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import type { Ability, CardDefinition, Effect, ObjectFilter } from '../src/index';
import { validateCard } from '../src/index';
import { singleFaceCard } from './dsl-helpers';

const THIS = { kind: 'this' } as const;

const grantChapter = (abilities: readonly Ability[]): Ability => ({
  kind: 'triggered',
  trigger: { kind: 'chapter', from: 1, to: 1 },
  effect: { kind: 'grantAbility', objects: THIS, abilities, duration: 'permanent' },
});

function saga(chapter: Ability): CardDefinition {
  const base = singleFaceCard({
    name: 'SYNTHETIC Validate Saga',
    manaCost: null,
    types: ['enchantment', 'land'],
    subtypes: ['Saga'],
    colors: [],
    colorIdentity: [],
    oracleText: '',
    abilities: [chapter],
  });
  const face = base.faces[0];
  if (face === undefined) throw new Error('no face');
  return { ...base, layout: 'saga', faces: [{ ...face, finalChapter: 1 }] };
}

const messages = (def: CardDefinition): string[] => validateCard(def).map((i) => i.message);

const MANA: Ability = {
  kind: 'mana',
  cost: [{ kind: 'tap' }],
  production: { kind: 'fixed', mana: ['C'] },
};
const ACTIVATED: Ability = {
  kind: 'activated',
  cost: [{ kind: 'mana', symbols: ['1'] }, { kind: 'tap' }],
  effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
};
const TRIGGERED: Ability = {
  kind: 'triggered',
  trigger: { kind: 'dies', what: THIS },
  effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
};

describe('an effect that gives an ability for good (CR 611.2a, 613.1f)', () => {
  test.each([
    ['a mana ability', MANA],
    ['an activated ability', ACTIVATED],
    ['a triggered ability', TRIGGERED],
  ] as const)('gives %s', (_what, ability) => {
    expect(validateCard(saga(grantChapter([ability])))).toEqual([]);
  });

  test('a static ability of a kind the engine does not read from the object is refused', () => {
    const refused: Ability = { kind: 'static', static: { kind: 'cantBeSacrificed' } };
    expect(messages(saga(grantChapter([refused])))).toEqual([
      expect.stringContaining(
        'an effect gives for good only a mana, activated or triggered ability',
      ),
    ]);
  });

  test('an activated ability that is itself invalid is reported, not accepted for being given', () => {
    const broken: Ability = { ...ACTIVATED, cost: [{ kind: 'mana', symbols: ['Q'] }] };
    expect(validateCard(saga(grantChapter([broken]))).length).toBeGreaterThan(0);
  });

  test('a grant gives at least one ability', () => {
    expect(messages(saga(grantChapter([])))).toEqual([expect.stringContaining('at least one')]);
  });
});

describe('the filter manaCostOneOf (CR 202.1, 107.4a)', () => {
  const search = (filter: ObjectFilter): CardDefinition => {
    const effect: Effect = {
      kind: 'search',
      player: { kind: 'you' },
      filter,
      max: 1,
      destinations: [{ zone: 'battlefield', count: 1 }],
      reveal: false,
      shuffle: true,
    };
    return saga({ kind: 'triggered', trigger: { kind: 'chapter', from: 1, to: 1 }, effect });
  };

  test('a list of costs of valid symbols is accepted', () => {
    expect(
      validateCard(search({ types: ['artifact'], manaCostOneOf: [['0'], ['1', 'G']] })),
    ).toEqual([]);
  });

  test.each([
    ['no cost listed', []],
    ['an empty cost', [[]]],
    ['an unknown symbol', [['Q']]],
  ] as const)('%s is refused', (_what, costs) => {
    const issues = validateCard(search({ types: ['artifact'], manaCostOneOf: costs }));
    expect(issues.map((i) => i.path).some((p) => p.includes('manaCostOneOf'))).toBe(true);
  });
});
