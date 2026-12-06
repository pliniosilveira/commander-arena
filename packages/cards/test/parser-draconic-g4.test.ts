// Group 4 of the Draconic Rage deck: mana in any combination of colors with a spend restriction.
// Crucible of the Spirit Dragon: "{T}, Remove X storage counters from ~: Add X mana in any combination of colors. Spend this mana only to cast Dragon spells or activate abilities of Dragons."
// Klauth, Unrivaled Ancient: "Whenever ~ attacks, add X mana in any combination of colors, where X is the total power of attacking creatures. Spend this mana only to cast spells. Until end of
// turn, you don't lose this mana as steps and phases end." The lines are the real Oracle text of the acceptance cards of the golden corpus; the others are SYNTHETIC near misses the grammar
// must not read. The engine runs what is lowered in packages/engine/test/scenario-xx-restricted-combination.test.ts.
import { describe, expect, test } from 'vitest';
import { read, readAll } from './parser-p5-helpers';

const CRUCIBLE =
  '{T}, Remove X storage counters from this land: Add X mana in any combination of colors. Spend this mana only to cast Dragon spells or activate abilities of Dragons.';
const KLAUTH =
  "Whenever this creature attacks, add X mana in any combination of colors, where X is the total power of attacking creatures. Spend this mana only to cast spells. Until end of turn, you don't lose this mana as steps and phases end.";

describe('Crucible of the Spirit Dragon (CR 107.3, 118.3, 122.1, 106.6, 605.3b)', () => {
  test('the real ability: a mana ability whose X is the counters removed, restricted to Dragons', () => {
    expect(readAll(CRUCIBLE, 'land').abilities).toEqual([
      {
        kind: 'mana',
        cost: [{ kind: 'tap' }, { kind: 'removeCountersAnyNumber', counter: 'storage' }],
        production: { kind: 'anyCombinationRemoved', counter: 'storage' },
        spendOnly: { subtypes: ['Dragon'], alsoAbilities: true },
      },
    ]);
  });

  test('another kind of counter names what the text says (SYNTHETIC)', () => {
    const [ability] = readAll(
      '{T}, Remove X charge counters from this artifact: Add X mana in any combination of colors.',
      'artifact',
    ).abilities;
    expect(ability).toEqual({
      kind: 'mana',
      cost: [{ kind: 'tap' }, { kind: 'removeCountersAnyNumber', counter: 'charge' }],
      production: { kind: 'anyCombinationRemoved', counter: 'charge' },
    });
  });

  test.each([
    // X in the cost with another mana
    '{T}, Remove X storage counters from this land: Add {C} for each storage counter removed this way.',
    '{T}, Remove X storage counters from this land: Add X mana of any one color.',
    '{T}, Remove X storage counters from this land: Add {C}{C}.',
    // an X that a ", where X is" defines would count it twice
    '{T}, Remove X storage counters from this land: Add X mana in any combination of colors, where X is the number of lands you control.',
    // the mana of X with a cost that does not say how many
    '{T}, Remove two storage counters from this land: Add X mana in any combination of colors.',
    '{T}, Remove any number of storage counters from this land: Add X mana in any combination of colors.',
    '{T}: Add X mana in any combination of colors.',
    // another cost that touches counters or gives up a permanent
    '{T}, Sacrifice this land, Remove X storage counters from this land: Add X mana in any combination of colors.',
  ])('another shape is dropped, never half read (SYNTHETIC): %s', (text) => {
    expect(read(text, 'land').abilities).toEqual([]);
  });

  test('outside a mana ability it is the cost of an ordinary activation, whose X is announced (SYNTHETIC)', () => {
    const [ability] = read(
      '{T}, Remove X storage counters from this land: You gain 1 life.',
      'land',
    ).abilities;
    expect(ability?.kind).toBe('activated');
  });
});

describe('Klauth, Unrivaled Ancient (CR 106.1b, 106.6, 500.5, 605.1b, 608.2d)', () => {
  test('the real ability: a triggered ability that adds the mana as it resolves, restricted to spells, that stays', () => {
    expect(readAll(KLAUTH, 'creature').abilities).toEqual([
      {
        kind: 'triggered',
        trigger: { kind: 'attacks', what: { kind: 'this' } },
        effect: {
          kind: 'addManaCombination',
          colors: ['W', 'U', 'B', 'R', 'G'],
          amount: {
            kind: 'aggregate',
            how: 'total',
            stat: 'power',
            filter: { types: ['creature'], attacking: true },
          },
          spendOnly: { anySpell: true },
          staysUntilEndOfTurn: true,
        },
      },
    ]);
  });

  test.each([
    // no restriction sentence, no duration sentence, or another one
    "Whenever this creature attacks, add X mana in any combination of colors, where X is the total power of attacking creatures. Until end of turn, you don't lose this mana as steps and phases end.",
    'Whenever this creature attacks, add X mana in any combination of colors, where X is the total power of attacking creatures. Spend this mana only to cast spells.',
    "Whenever this creature attacks, add X mana in any combination of colors, where X is the total power of attacking creatures. Spend this mana only to cast creature spells. Until end of turn, you don't lose this mana as steps and phases end.",
    "Whenever this creature attacks, add X mana in any combination of colors, where X is the total power of attacking creatures. Spend this mana only to cast spells. Until your next turn, you don't lose this mana as steps and phases end.",
    // a number in place of X, another way to say it
    "Whenever this creature attacks, add three mana in any combination of colors. Spend this mana only to cast spells. Until end of turn, you don't lose this mana as steps and phases end.",
  ])('another shape is dropped, never half read (SYNTHETIC): %s', (text) => {
    expect(read(text, 'creature').abilities).toEqual([]);
  });
});
