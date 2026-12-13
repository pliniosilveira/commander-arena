// Keyword batch 1 (the first run of `pnpm corpus:families`): the wordings of horsemanship, soulshift
// and modular, read through the whole pipeline and compared with the engine AST. The lines are
// the real example lines of the families of reports/families.json (the owner's run); no real card
// is marked supported here. That the engine runs what is lowered is in the engine's scenario tests
// (scenario-xx-horsemanship, scenario-xx-soulshift, scenario-xx-modular).
import { describe, expect, test } from 'vitest';
import { dropped, readAll, spellEffect, T1 } from './parser-p5-helpers';

describe('horsemanship (CR 702.31)', () => {
  test('the keyword line, in a list, and granted', () => {
    expect(readAll('Horsemanship', 'creature').abilities).toEqual([
      { kind: 'keyword', keyword: { kind: 'horsemanship' } },
    ]);
    expect(readAll('Haste; horsemanship', 'creature').abilities).toEqual([
      { kind: 'keyword', keyword: { kind: 'haste' } },
      { kind: 'keyword', keyword: { kind: 'horsemanship' } },
    ]);
    expect(spellEffect('Target creature gains horsemanship until end of turn.')).toEqual({
      kind: 'grantKeyword',
      objects: T1,
      keyword: { kind: 'horsemanship' },
      duration: 'untilEndOfTurn',
    });
  });

  test('a static grant and a filter on the keyword', () => {
    expect(readAll('Creatures you control have horsemanship.', 'creature').abilities).toMatchObject(
      [{ kind: 'static', static: { kind: 'grantKeyword', keyword: { kind: 'horsemanship' } } }],
    );
    expect(spellEffect('Destroy target creature with horsemanship.')).toMatchObject({
      kind: 'destroy',
    });
  });

  test('a grant with no duration is a general gap, not horsemanship: it is dropped for flying too', () => {
    expect(dropped('Target creature gains horsemanship.', 'sorcery')).toMatchObject({
      reason: 'unrecognised',
    });
    expect(dropped('Target creature gains flying.', 'sorcery')).toMatchObject({
      reason: 'unrecognised',
    });
  });

  test('a near miss is still dropped whole', () => {
    expect(dropped('Horsemanship 2', 'creature')).toMatchObject({ reason: 'unrecognised' });
  });
});

describe('soulshift (CR 702.46a) and modular (CR 702.43a)', () => {
  test.each([
    ['Soulshift 3', [{ kind: 'soulshift', count: 3 }]],
    [
      'Soulshift 4, soulshift 4',
      [
        { kind: 'soulshift', count: 4 },
        { kind: 'soulshift', count: 4 },
      ],
    ],
    ['Flying; soulshift 2', [{ kind: 'flying' }, { kind: 'soulshift', count: 2 }]],
    ['Modular 2', [{ kind: 'modular', count: 2 }]],
    ['Flying; modular 1', [{ kind: 'flying' }, { kind: 'modular', count: 1 }]],
  ] as const)('the keyword line "%s"', (line, keywords) => {
    expect(readAll(line, 'creature').abilities).toEqual(
      keywords.map((keyword) => ({ kind: 'keyword', keyword })),
    );
  });

  test('the number is required, and a variable one is not read', () => {
    expect(dropped('Soulshift', 'creature')).toMatchObject({ reason: 'unrecognised' });
    expect(dropped('Modular', 'creature')).toMatchObject({ reason: 'unrecognised' });
    expect(dropped('Modular—Sunburst', 'creature')).toMatchObject({ reason: 'unrecognised' });
    expect(
      dropped('Soulshift X, where X is the number of Spirits you control.', 'creature'),
    ).toMatchObject({ reason: 'unrecognised' });
  });

  test('the expanded wordings are read as the abilities the keywords stand for', () => {
    expect(
      readAll(
        'When this creature dies, you may return target Spirit card with mana value 2 or less from your graveyard to your hand.',
        'creature',
      ).abilities,
    ).toMatchObject([
      { kind: 'triggered', optional: true, effect: { kind: 'moveToZone', to: 'hand' } },
    ]);
    expect(
      readAll('This creature enters with three +1/+1 counters on it.', 'creature').abilities,
    ).toEqual([
      {
        kind: 'replacement',
        replacement: { kind: 'entersWithCounters', counter: '+1/+1', count: 3 },
      },
    ]);
  });
});
