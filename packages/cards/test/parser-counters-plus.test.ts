// "If one or more +1/+1 counters would be put on <a permanent you control>, that many plus one +1/+1 counters are put on it instead." (the Quandrix Unlimited deck, group A):
// the engine's `countersPlus` read by the grammar (replacement.counters-plus). The lines of `REAL` are the real Oracle wordings of Hardened Scales, Benevolent Hydra, Kami of
// Whispered Hopes and Ozolith, the Shattered Spire (names replaced by ~ where they said their own); every other line is SYNTHETIC: the same shape over other numbers and the
// near misses the grammar must not read. The engine runs what is lowered in packages/engine/test/scenario-xx-counters-plus.test.ts.
import { syntheticCard, validateCard } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { dropped, type FaceType, readAll } from './parser-p5-helpers';

const abilities = (text: string, type: FaceType = 'creature') => readAll(text, type).abilities;
const drop = (text: string, type: FaceType = 'creature') => dropped(text, type);

const replacement = (what: Record<string, unknown>, extra = 1) => [
  { kind: 'replacement', replacement: { kind: 'countersPlus', what, counter: '+1/+1', extra } },
];

const REAL: readonly [string, FaceType, string, Record<string, unknown>][] = [
  [
    'Hardened Scales',
    'enchantment',
    'If one or more +1/+1 counters would be put on a creature you control, that many plus one +1/+1 counters are put on it instead.',
    { types: ['creature'], controller: 'you' },
  ],
  [
    'Benevolent Hydra',
    'creature',
    'If one or more +1/+1 counters would be put on another creature you control, that many plus one +1/+1 counters are put on it instead.',
    { types: ['creature'], controller: 'you', other: true },
  ],
  [
    'Kami of Whispered Hopes',
    'creature',
    'If one or more +1/+1 counters would be put on a permanent you control, that many plus one +1/+1 counters are put on that permanent instead.',
    { controller: 'you' },
  ],
  [
    'Ozolith, the Shattered Spire',
    'artifact',
    'If one or more +1/+1 counters would be put on an artifact or creature you control, that many plus one +1/+1 counters are put on it instead.',
    { anyOf: [{ types: ['artifact'] }, { types: ['creature'] }], controller: 'you' },
  ],
];

describe('the real wordings', () => {
  test.each(REAL)('%s', (_name, type, text, what) => {
    expect(abilities(text, type)).toEqual(replacement(what));
  });

  test('what is lowered is a valid card for the engine', () => {
    const card = syntheticCard('SYNTHETIC Growth Scales');
    const face = card.faces[0];
    if (face === undefined) throw new Error('no face');
    for (const [, type, text] of REAL) {
      const [ability] = abilities(text, type);
      if (ability === undefined) throw new Error('not read');
      expect(
        validateCard({ ...card, faces: [{ ...face, abilities: [ability] }] } as never),
      ).toEqual([]);
    }
  });

  test('a number word or a digit for the extra counters', () => {
    const line = (n: string) =>
      `If one or more +1/+1 counters would be put on a creature you control, that many plus ${n} +1/+1 counters are put on it instead.`;
    for (const n of ['two', '2']) {
      expect(abilities(line(n))).toEqual(
        replacement({ types: ['creature'], controller: 'you' }, 2),
      );
    }
  });

  test('Optimization Annex: charge counters on an artifact you control', () => {
    expect(
      abilities(
        'If one or more charge counters would be put on an artifact you control, that many plus one charge counters are put on it instead.',
        'creature',
      ),
    ).toEqual([
      {
        kind: 'replacement',
        replacement: {
          kind: 'countersPlus',
          what: { types: ['artifact'], controller: 'you' },
          counter: 'charge',
          extra: 1,
        },
      },
    ]);
  });

  test('it reads between other abilities of the same card', () => {
    const [flying, scales] = abilities(`Flying\n${REAL[1]?.[2]}`, 'creature');
    expect(flying).toEqual({ kind: 'keyword', keyword: { kind: 'flying' } });
    expect(scales).toEqual(replacement(REAL[1]?.[3] ?? {})[0]);
  });
});

describe('what is not read', () => {
  test.each([
    'If one or more +1/+1 counters would be put on a creature you control, that many plus one +1/+1 counters are put on it instead',
    'If one or more +1/+1 counters would be put on a creature you control, that many plus one +1/+1 counters are put on it.',
    'If one or more charge counters would be put on a creature you control, that many plus one +1/+1 counters are put on it instead.',
    'If one or more counters would be put on a creature you control, that many plus one counters are put on it instead.',
    'If one or more +1/+1 counters would be put on a creature an opponent controls, that many plus one +1/+1 counters are put on it instead.',
    'If one or more +1/+1 counters would be put on a creature, that many plus one +1/+1 counters are put on it instead.',
    'If one or more +1/+1 counters would be put on creatures you control, that many plus one +1/+1 counters are put on them instead.',
    'If one or more +1/+1 counters would be put on a creature you control, three times that many +1/+1 counters are put on it instead.',
    'If one or more +1/+1 counters would be put on a creature you control, that many plus X +1/+1 counters are put on it instead.',
    'If one or more +1/+1 counters would be put on a creature you control, that many plus 0 +1/+1 counters are put on it instead.',
    'If one or more +1/+1 counters would be put on a creature you control, that many plus one +1/+1 counters are put on target creature instead.',
    'If one or more +1/+1 counters would be put on a creature you control, that many plus one +1/+1 counters are put on it instead if you control a Dragon.',
  ])('%s', (text) => {
    expect(drop(text).ability).toBeDefined();
  });
});

// Winding Constrictor: "that many plus one of each of those kinds of counters" (every kind of counter, on an artifact or creature you control) and the same for the counters its
// controller gets. The lines are the real Oracle wordings of Winding Constrictor.
describe('Winding Constrictor: every kind of counter, and the counters a player gets', () => {
  const ON_PERMANENTS =
    'If one or more counters would be put on an artifact or creature you control, that many plus one of each of those kinds of counters are put on that permanent instead.';
  const ON_PLAYER =
    'If you would get one or more counters, you get that many plus one of each of those kinds of counters instead.';

  test('the counters on an artifact or creature you control name no kind', () => {
    expect(abilities(ON_PERMANENTS)).toEqual([
      {
        kind: 'replacement',
        replacement: {
          kind: 'countersPlus',
          what: { anyOf: [{ types: ['artifact'] }, { types: ['creature'] }], controller: 'you' },
          extra: 1,
        },
      },
    ]);
  });

  test('the counters its controller gets', () => {
    expect(abilities(ON_PLAYER)).toEqual([
      { kind: 'replacement', replacement: { kind: 'playerCountersPlus', extra: 1 } },
    ]);
  });

  test('both lines of the card, and what is lowered is a valid card', () => {
    const both = abilities(`${ON_PERMANENTS}\n${ON_PLAYER}`);
    expect(both.map((a) => (a.kind === 'replacement' ? a.replacement.kind : a.kind))).toEqual([
      'countersPlus',
      'playerCountersPlus',
    ]);
    const card = syntheticCard('SYNTHETIC Growth Scales');
    const face = card.faces[0];
    if (face === undefined) throw new Error('no face');
    expect(validateCard({ ...card, faces: [{ ...face, abilities: both }] } as never)).toEqual([]);
  });

  test.each([
    'If one or more counters would be put on an artifact or creature you control, that many plus one of each of those kinds of counters are put on that permanent instead',
    'If one or more counters would be put on an artifact or creature an opponent controls, that many plus one of each of those kinds of counters are put on that permanent instead.',
    'If you would get one or more counters, you get that many plus one of each of those kinds of counters instead if you control a Dragon.',
    'If an opponent would get one or more counters, they get that many plus one of each of those kinds of counters instead.',
  ])('%s is not read', (text) => {
    expect(drop(text).ability).toBeDefined();
  });
});
