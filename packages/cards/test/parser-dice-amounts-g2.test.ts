// Draconic Rage deck, group 2 (dice used in amounts and sequences): the lowering of the real lines of Wild Endeavor, Neverwinter Hydra, Bag of Tricks and Sword of Hours, and the near
// misses the grammar must not read. The engine runs what is lowered in scenario-dice-amounts-g2.test.ts. CR 706.2, 706.3, 701.20, 701.23, 701.10, 614.12.
import { describe, expect, test } from 'vitest';
import { read, readAll } from './parser-p5-helpers';

describe('Wild Endeavor: the search for a number of basic lands equal to the other result', () => {
  test('the real line: the roll, the tokens by the result chosen, the search by the other result', () => {
    const { spell } = readAll(
      'Roll two d4 and choose one result. Create a number of 3/3 green Beast creature tokens equal to that result. Then search your library for a number of basic land cards equal to the other result, put them onto the battlefield tapped, then shuffle.',
      'sorcery',
    );
    expect(spell?.effect).toMatchObject({
      kind: 'sequence',
      effects: [
        { kind: 'rollDie', sides: 4, count: 2 },
        { kind: 'createToken', count: { kind: 'dieResult' } },
        {
          kind: 'search',
          filter: { types: ['land'], supertypes: ['basic'] },
          maxAmount: { kind: 'otherDieResult' },
          destinations: [{ zone: 'battlefield', tapped: true, count: 'rest' }],
          shuffle: true,
        },
      ],
    });
  });

  test('"the other result" with no two dice rolled before it is not read', () => {
    const parsed = read(
      'Search your library for a number of basic land cards equal to the other result, put them onto the battlefield tapped, then shuffle.',
      'sorcery',
    );
    expect(parsed.spell).toBeNull();
    expect(parsed.unparsed).toHaveLength(1);
  });
});

describe('Neverwinter Hydra: "As ~ enters, roll X d6"', () => {
  test('the real line makes the roll and the counters of the total', () => {
    const { abilities } = readAll(
      'As ~ enters, roll X d6. It enters with a number of +1/+1 counters on it equal to the total of those results.',
      'creature',
    );
    expect(abilities).toEqual([
      { kind: 'replacement', replacement: { kind: 'asEntersRollDice', sides: 6 } },
      {
        kind: 'replacement',
        replacement: {
          kind: 'entersWithCounters',
          counter: '+1/+1',
          count: { kind: 'diceTotalAsEntered' },
        },
      },
    ]);
  });

  test('another count of dice, a modifier or another total is not read', () => {
    for (const text of [
      'As ~ enters, roll two d6. It enters with a number of +1/+1 counters on it equal to the total of those results.',
      'As ~ enters, roll X d6 and add 2. It enters with a number of +1/+1 counters on it equal to the total of those results.',
      'As ~ enters, roll X d6. It enters with a number of +1/+1 counters on it equal to the highest of those results.',
    ]) {
      const parsed = read(text, 'creature');
      expect(parsed.abilities, text).toEqual([]);
      expect(parsed.unparsed, text).toHaveLength(1);
    }
  });
});

describe('Bag of Tricks: reveal until a creature card with mana value equal to the result', () => {
  test('the real line: a d8, then the reveal with the exact mana value', () => {
    const { abilities } = readAll(
      '{4}{G}, {T}: Roll a d8. Reveal cards from the top of your library until you reveal a creature card with mana value equal to the result. Put that card onto the battlefield and the rest on the bottom of your library in a random order.',
      'artifact',
    );
    expect(abilities).toMatchObject([
      {
        kind: 'activated',
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'rollDie', sides: 8 },
            {
              kind: 'revealUntil',
              filter: {
                types: ['creature'],
                manaValueAtMost: { kind: 'dieResult' },
                manaValueExact: true,
              },
              put: 'battlefield',
            },
          ],
        },
      },
    ]);
  });

  test('with no roll before it the result is not read', () => {
    const parsed = read(
      'Reveal cards from the top of your library until you reveal a creature card with mana value equal to the result. Put that card onto the battlefield and the rest on the bottom of your library in a random order.',
      'sorcery',
    );
    expect(parsed.spell).toBeNull();
    expect(parsed.unparsed).toHaveLength(1);
  });
});

describe('Sword of Hours: doubling the counters when the result beats the damage dealt', () => {
  test('the real line: the roll, then the double when the result is greater than the damage or is 12', () => {
    const { abilities } = readAll(
      'Whenever equipped creature deals combat damage, roll a d12. If the result is greater than the damage dealt or the result is 12, double the number of +1/+1 counters on that creature.',
      'artifact',
      ['Equipment'],
    );
    expect(abilities).toEqual([
      {
        kind: 'triggered',
        trigger: { kind: 'dealsCombatDamage', what: { kind: 'attached' }, to: 'any' },
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'rollDie', sides: 12 },
            {
              kind: 'conditional',
              condition: {
                kind: 'or',
                terms: [
                  { kind: 'dieResultAbove', than: { kind: 'triggerDamage' } },
                  { kind: 'dieResult', compare: { cmp: 'equal', value: 12 } },
                ],
              },
              effect: { kind: 'doubleCounters', objects: { kind: 'attached' }, counter: '+1/+1' },
            },
          ],
        },
      },
    ]);
  });

  test('"the damage dealt" with no roll before the comparison is not read', () => {
    const parsed = read(
      'Whenever equipped creature deals combat damage, if the result is greater than the damage dealt, draw a card.',
      'artifact',
      ['Equipment'],
    );
    expect(parsed.abilities).toEqual([]);
    expect(parsed.unparsed).toHaveLength(1);
  });
});
