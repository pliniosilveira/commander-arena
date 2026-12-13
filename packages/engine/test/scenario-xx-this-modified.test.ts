// "As long as this creature is modified" (Orochi Merge-Keeper, CR 700.9, 611.3a, 613.8) and the last-known information of a creature that was modified as it died (One with the Kami,
// CR 603.10a, 113.7a): the engine's `thisMatches` with `modified` in the condition of a static ability, and a dies trigger whose filter says `modified`. SYNTHETIC cards.
import { describe, expect, test } from 'vitest';
import type { Ability } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import type { CardDefinition } from '../src/cards/definition';
import { singleFace } from '../src/cards/fixtures/helpers';
import { scenario } from '../src/testing';

const base = {
  manaCost: ['1'],
  colors: [],
  colorIdentity: [],
  oracleText: 'test',
} as const;

function creature(name: string, ...abilities: readonly Ability[]): CardDefinition {
  return singleFace({
    name,
    ...base,
    types: ['creature'],
    subtypes: ['Bear'],
    power: 1,
    toughness: 1,
    abilities,
  });
}

const FLYER = creature('SYNTHETIC Modified Flyer', {
  kind: 'static',
  static: {
    kind: 'grantKeyword',
    subject: { kind: 'this' },
    keyword: { kind: 'flying' },
  },
  condition: { kind: 'thisMatches', filter: { modified: true } },
});

const AURA = singleFace({
  name: 'SYNTHETIC Modified Aura',
  ...base,
  types: ['enchantment'],
  subtypes: ['Aura'],
  abilities: [{ kind: 'keyword', keyword: { kind: 'enchant', filter: { types: ['creature'] } } }],
});

const flying = (g: ReturnType<ReturnType<typeof scenario>['build']>, card: string) =>
  g
    .view(0)
    .battlefield.find((o) => o.id === g.id(card))
    ?.keywords.includes('flying') === true;

describe('a static ability whose condition is "~ is modified" (CR 700.9, 611.3a)', () => {
  test('is a valid card', () => {
    expect(validateCard(FLYER)).toEqual([]);
  });

  test.each([
    ['no counter, nothing attached', {}, false],
    ['a counter on it', { counters: { '+1/+1': 1 } }, true],
  ] as const)('%s', (_name, options, expected) => {
    const g = scenario()
      .define(FLYER)
      .seat(0)
      .battlefield(FLYER.name, options)
      .seat(0)
      .at('precombatMain')
      .build();
    expect(flying(g, FLYER.name)).toBe(expected);
  });

  test('an Aura its controller controls modifies it; one an opponent controls does not (CR 700.9)', () => {
    const mine = scenario()
      .define(FLYER)
      .define(AURA)
      .seat(0)
      .battlefield(FLYER.name, { label: 'host' })
      .battlefield(AURA.name, { attachedTo: 'host' })
      .at('precombatMain')
      .build();
    expect(flying(mine, 'host')).toBe(true);
    const theirs = scenario({ seats: 3 })
      .define(FLYER)
      .define(AURA)
      .seat(0)
      .battlefield(FLYER.name, { label: 'host' })
      .seat(2)
      .battlefield(AURA.name, { attachedTo: 'host' })
      .seat(0)
      .at('precombatMain')
      .build();
    expect(flying(theirs, 'host')).toBe(false);
  });

  test('a layer 4 effect cannot have it: the types would depend on what the types are (CR 613.8)', () => {
    const def = creature('SYNTHETIC Modified Land', {
      kind: 'static',
      static: { kind: 'setTypes', subject: { kind: 'this' }, types: ['land'] },
      condition: { kind: 'thisMatches', filter: { modified: true } },
    });
    expect(
      validateCard(def)
        .map((i) => i.message)
        .join('\n'),
    ).toContain('may only have a condition that reads no characteristic');
  });
});

describe('an additional combat phase of a batch of attackers (CR 500.8, 508.1, 603.2)', () => {
  const batch = (trigger: Extract<Ability, { kind: 'triggered' }>['trigger']) =>
    creature('SYNTHETIC Extra Combat', {
      kind: 'triggered',
      trigger,
      effect: { kind: 'extraCombat' },
    });

  test('is accepted for "whenever one or more creatures you control attack"', () => {
    expect(
      validateCard(
        batch({ kind: 'attackBatch', who: 'you', atLeast: 1, what: { types: ['creature'] } }),
      ),
    ).toEqual([]);
  });

  test('is still refused for a trigger of no combat', () => {
    const issues = validateCard(batch({ kind: 'dies', what: { kind: 'this' } }));
    expect(issues.map((i) => i.message).join('\n')).toContain(
      'an additional combat phase is added by',
    );
  });
});
