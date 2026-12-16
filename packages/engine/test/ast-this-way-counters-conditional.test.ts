// validateCard for "for each counter put on a creature this way" after instructions that each put a counter only when a condition holds (Kathril, Aspect Warper; SYNTHETIC card defined
// here; CR 122.6, 608.2c): a count of the counters really put is 0 when none was, so it reads after a `conditional` of `addCounters` with no else; every other count still needs an
// instruction that always produces it.
import { describe, expect, test } from 'vitest';
import { isFeatureSupported } from '../src/ast/features';
import type { Ability, Condition, Effect } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import { singleFace } from '../src/cards/fixtures/helpers';

const issues = (abilities: readonly Ability[]) =>
  validateCard(
    singleFace({
      name: 'SYNTHETIC Counter Sentinel',
      manaCost: ['2', 'G'],
      types: ['creature'],
      subtypes: ['Insect'],
      colors: ['G'],
      colorIdentity: ['G'],
      power: 3,
      toughness: 3,
      oracleText: 'test',
      abilities: [...abilities],
    }),
  ).map((i) => `${i.path}: ${i.message}`);

const enters = (...effects: Effect[]): Ability => ({
  kind: 'triggered',
  trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
  effect: { kind: 'sequence', effects },
});

const FLYER_IN_GRAVEYARD: Condition = {
  kind: 'cardsInGraveyard',
  compare: { cmp: 'atLeast', value: 1 },
  filter: { types: ['creature'], keywords: ['flying'] },
};

const maybeCounter: Effect = {
  kind: 'conditional',
  condition: FLYER_IN_GRAVEYARD,
  effect: { kind: 'addCounters', objects: { kind: 'this' }, counter: 'flying', count: 1 },
};

const forEachPut: Effect = {
  kind: 'addCounters',
  objects: { kind: 'this' },
  counter: '+1/+1',
  count: { kind: 'thisWay', what: 'countersPut' },
};

describe('a count of the counters put this way', () => {
  test('is read after a conditional that puts counters, which may not run (the count is then 0)', () => {
    expect(issues([enters(maybeCounter, forEachPut)])).toEqual([]);
  });

  test('is read after a conditional of a sequence that puts counters', () => {
    const nested: Effect = {
      kind: 'conditional',
      condition: FLYER_IN_GRAVEYARD,
      effect: { kind: 'sequence', effects: [maybeCounter] },
    };
    expect(issues([enters(nested, forEachPut)])).toEqual([]);
  });

  test('still needs an instruction before it that puts counters', () => {
    expect(issues([enters(forEachPut)]).join('\n')).toContain('needs an addCounters effect');
    const draws: Effect = {
      kind: 'conditional',
      condition: FLYER_IN_GRAVEYARD,
      effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
    };
    expect(issues([enters(draws, forEachPut)]).join('\n')).toContain('needs an addCounters effect');
  });

  test('another count of a conditional instruction is still not readable (a card drawn this way)', () => {
    const draws: Effect = {
      kind: 'conditional',
      condition: FLYER_IN_GRAVEYARD,
      effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
    };
    const lose: Effect = {
      kind: 'loseLife',
      player: { kind: 'you' },
      amount: { kind: 'thisWay', what: 'cardsDrawn' },
    } as Effect;
    expect(issues([enters(draws, lose)]).join('\n')).toContain('needs');
  });
});

describe('chooseObjects.automatic', () => {
  const choose = (over: Record<string, unknown>): Effect =>
    ({
      kind: 'chooseObjects',
      id: 'c',
      filter: { types: ['creature'], zone: 'battlefield', controller: 'you' },
      count: 1,
      ...over,
    }) as Effect;
  const put: Effect = {
    kind: 'addCounters',
    objects: { kind: 'chosen', id: 'c' },
    counter: 'flying',
    count: 1,
  };

  test('is a choice of exactly this many, made by the controller', () => {
    expect(isFeatureSupported('selector:chooseObjectsAutomatic')).toBe(true);
    expect(issues([enters(choose({ exactly: true, automatic: true }), put)])).toEqual([]);
  });

  test.each([
    ['without exactly', { automatic: true }],
    ['with anyNumber', { automatic: true, exactly: true, anyNumber: true }],
    ['with another chooser', { automatic: true, exactly: true, chooser: { kind: 'eachOpponent' } }],
    ['with perOpponent', { automatic: true, exactly: true, perOpponent: true }],
    ['with atRandom', { automatic: true, exactly: true, atRandom: true }],
    ['that is not true', { automatic: false, exactly: true }],
  ])('is refused %s', (_why, over) => {
    expect(issues([enters(choose(over), put)]).join('\n')).toContain('automatic');
  });
});
