// Gran-Gran (CR 601.2f, 604.2): "Noncreature spells you cast cost {1} less to cast as long as there are three or more Lesson cards in your graveyard.": the real
// Oracle line read through the whole pipeline and the node it lowers to, SYNTHETIC variants and the near misses. The engine runs what is lowered in
// packages/engine/test/scenario-xx-cost-reduction-condition.test.ts.
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

const creature = (text: string) => readAll(text, 'creature', ['Human']).abilities;

describe('"... cost {N} less to cast as long as ..."', () => {
  test('the real line of Gran-Gran', () => {
    const [a] = creature(
      'Noncreature spells you cast cost {1} less to cast as long as there are three or more Lesson cards in your graveyard.',
    );
    expect(a).toMatchObject({
      kind: 'static',
      static: { kind: 'costReduction', amount: 1 },
      condition: { kind: 'amountIs', compare: { cmp: 'atLeast', value: 3 } },
    });
  });

  test('a count of permanents (SYNTHETIC)', () => {
    const [a] = creature(
      'Creature spells you cast cost {2} less to cast as long as you control an artifact.',
    );
    expect(a).toMatchObject({
      kind: 'static',
      static: { kind: 'costReduction', amount: 2 },
      condition: { kind: 'controlsAtLeast' },
    });
  });

  test('"if" is not "as long as", so the line is not read', () => {
    expect(
      dropped(
        'Noncreature spells you cast cost {1} less to cast if there are three or more Lesson cards in your graveyard.',
        'creature',
        ['Human'],
      ).text,
    ).toContain('Noncreature spells');
  });
});

describe('Beast, Erudite Aerialist: "As long as you\'ve put one or more +1/+1 counters on ~ this turn, he has flying."', () => {
  const read = (text: string) => creature(text);

  test('the real line', () => {
    expect(
      read("As long as you've put one or more +1/+1 counters on ~ this turn, he has flying."),
    ).toMatchObject([
      {
        kind: 'static',
        static: { kind: 'grantKeyword', keyword: { kind: 'flying' } },
        condition: { kind: 'counterPutOnThisThisTurn', counter: '+1/+1', by: 'you' },
      },
    ]);
  });

  test('a counter of another kind and "it" (SYNTHETIC)', () => {
    expect(
      read("As long as you've put one or more charge counters on ~ this turn, ~ has flying."),
    ).toMatchObject([
      { condition: { kind: 'counterPutOnThisThisTurn', counter: 'charge', by: 'you' } },
    ]);
  });
});

describe('Geyser Drake, Naiad of Hidden Coves: "During turns other than yours, spells you cast cost {1} less to cast."', () => {
  test('the real line: a reduction that holds when it is not the turn of the controller', () => {
    const [a] = creature('During turns other than yours, spells you cast cost {1} less to cast.');
    expect(a).toMatchObject({
      kind: 'static',
      static: { kind: 'costReduction', amount: 1, spells: { controller: 'you' } },
      condition: { kind: 'not', term: { kind: 'yourTurn' } },
    });
  });

  test('a filtered subject and another amount (SYNTHETIC)', () => {
    const [a] = creature(
      'During turns other than yours, instant spells you cast cost {2} less to cast.',
    );
    expect(a).toMatchObject({
      static: { kind: 'costReduction', amount: 2, spells: { types: ['instant'] } },
      condition: { kind: 'not', term: { kind: 'yourTurn' } },
    });
  });

  test('a second condition is not read', () => {
    expect(
      dropped(
        'During turns other than yours, spells you cast cost {1} less to cast as long as you control an artifact.',
        'creature',
        ['Drake'],
      ).text,
    ).toContain('During turns other than yours');
  });
});
