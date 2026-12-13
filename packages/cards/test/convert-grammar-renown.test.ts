// Renown (CR 702.112): the keyword line, "~ is renowned" after "as long as" and "~ becomes renowned"
// as a trigger, read through the whole pipeline and compared with the engine AST. The lines are the
// real example lines of the renown family of reports/families.json (the owner's run); no real card
// is marked supported here. That the engine runs what is lowered is in the engine's scenario test
// (scenario-xx-renown).
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

describe('renown (CR 702.112a)', () => {
  test.each([
    ['Renown 1', [{ kind: 'renown', count: 1 }]],
    ['Renown 6', [{ kind: 'renown', count: 6 }]],
    ['Flying; renown 2', [{ kind: 'flying' }, { kind: 'renown', count: 2 }]],
    ['First strike; renown 1', [{ kind: 'firstStrike' }, { kind: 'renown', count: 1 }]],
  ] as const)('the keyword line "%s"', (line, keywords) => {
    expect(readAll(line, 'creature').abilities).toEqual(
      keywords.map((keyword) => ({ kind: 'keyword', keyword })),
    );
  });

  test('the number is required, and a variable one is not read', () => {
    expect(dropped('Renown', 'creature')).toMatchObject({ reason: 'unrecognised' });
    expect(dropped('Renown X', 'creature')).toMatchObject({ reason: 'unrecognised' });
  });
});

describe('"is renowned" and "becomes renowned" (CR 702.112b)', () => {
  test('"As long as this creature is renowned, it has menace." (Goblin Glory Chaser)', () => {
    expect(
      readAll('As long as this creature is renowned, it has menace.', 'creature').abilities,
    ).toMatchObject([
      {
        kind: 'static',
        condition: { kind: 'thisRenowned' },
        static: { kind: 'grantKeyword', keyword: { kind: 'menace' } },
      },
    ]);
  });

  test('"When this creature becomes renowned, ..." is a trigger of the creature itself', () => {
    expect(
      readAll('When this creature becomes renowned, draw a card.', 'creature').abilities,
    ).toMatchObject([
      {
        kind: 'triggered',
        trigger: { kind: 'becomesRenowned', what: { kind: 'this' } },
        effect: { kind: 'draw', count: 1 },
      },
    ]);
  });

  test('another creature, or a negation, is not read', () => {
    expect(
      dropped('As long as target creature is renowned, it has menace.', 'creature'),
    ).toMatchObject({ reason: 'unrecognised' });
    expect(
      dropped("As long as this creature isn't renowned, it has menace.", 'creature'),
    ).toMatchObject({ reason: 'unrecognised' });
  });
});
