// Keyword batch 2 (`pnpm corpus:families`, the next keywords by number of cards): the wordings of
// fading, rampage and ingest, read through the whole pipeline and compared with the engine AST. The
// lines are the real example lines of the families of reports/families.json (the owner's run); no
// real card is marked supported here. That the engine runs what is lowered is in
// scenario-xx-keyword-batch-2.
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

describe('fading (CR 702.32a), rampage (CR 702.23a) and ingest (CR 702.115a)', () => {
  test.each([
    ['Fading 4', [{ kind: 'fading', count: 4 }]],
    ['Flying; fading 3', [{ kind: 'flying' }, { kind: 'fading', count: 3 }]],
    ['Rampage 2', [{ kind: 'rampage', count: 2 }]],
    [
      'Rampage 1, rampage 3',
      [
        { kind: 'rampage', count: 1 },
        { kind: 'rampage', count: 3 },
      ],
    ],
    ['Ingest', [{ kind: 'ingest' }]],
    ['Flying; ingest', [{ kind: 'flying' }, { kind: 'ingest' }]],
  ] as const)('the keyword line "%s"', (line, keywords) => {
    expect(readAll(line, 'creature').abilities).toEqual(
      keywords.map((keyword) => ({ kind: 'keyword', keyword })),
    );
  });

  test('the number is required for fading and rampage, and a variable one is not read', () => {
    expect(dropped('Fading', 'creature')).toMatchObject({ reason: 'unrecognised' });
    expect(dropped('Rampage', 'creature')).toMatchObject({ reason: 'unrecognised' });
    expect(dropped('Rampage X', 'creature')).toMatchObject({ reason: 'unrecognised' });
  });

  test('a near miss of ingest is still dropped whole', () => {
    expect(dropped('Ingest 2', 'creature')).toMatchObject({ reason: 'unrecognised' });
  });
});
