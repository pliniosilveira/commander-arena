// The Undead Unleashed deck, groups 1 and 2: the real Oracle lines of Wilhelt, the Rotcleaver and Prowling Geistcatcher read through the whole pipeline, and the near misses the grammar
// must not read (SYNTHETIC wordings). The engine runs what is lowered in convert-grammar-engine-wilhelt.test.ts and convert-grammar-engine-geistcatcher.test.ts.
import { describe, expect, test } from 'vitest';
import { read, readAll } from './parser-p5-helpers';

const NOT_READ = (text: string, subtypes: string[] = []) => {
  const parsed = read(text, 'creature', subtypes);
  expect(parsed.abilities, text).toEqual([]);
  expect(parsed.unparsed, text).toHaveLength(1);
};

describe('"..., if it didn\'t have decayed, ..." (Wilhelt, the Rotcleaver; CR 603.4, 603.10a, 113.7a, 702.147a)', () => {
  test('the real text: the intervening "if" asks the keyword the Zombie had as it last was', () => {
    const parsed = readAll(
      "Whenever another Zombie you control dies, if it didn't have decayed, create a 2/2 black Zombie creature token with decayed.",
      'creature',
      ['Zombie'],
    );
    expect(parsed.abilities[0]).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'dies', what: { subtypes: ['Zombie'], other: true, controller: 'you' } },
      interveningIf: { kind: 'subjectMatches', filter: { notKeywords: ['decayed'] } },
      effect: { kind: 'createToken' },
    });
  });

  test('"it had" asks for the keyword (SYNTHETIC)', () => {
    const parsed = readAll(
      'Whenever another creature you control dies, if that creature had flying, you gain 1 life.',
      'creature',
    );
    expect(parsed.abilities[0]).toMatchObject({
      interveningIf: { kind: 'subjectMatches', filter: { keywords: ['flying'] } },
    });
  });

  test.each([
    "Whenever another Zombie you control dies, if it doesn't have decayed, you gain 1 life.",
    'Whenever another Zombie you control dies, if it had flying and trample, you gain 1 life.',
    'Whenever another Zombie you control dies, if it had flying or reach, you gain 1 life.',
    'Whenever another Zombie you control dies, if it had no flying, you gain 1 life.',
    'Whenever another Zombie you control dies, if it had banana, you gain 1 life.',
  ])('another wording is dropped, never half read (SYNTHETIC): %s', (text) => {
    NOT_READ(text, ['Zombie']);
  });
});

describe('"Whenever you sacrifice another creature, exile it. If that creature was a token, ..." (Prowling Geistcatcher; CR 111.1, 603.10a, 113.7a)', () => {
  test('the real text with its second ability: the exile is linked, the counter follows a token test', () => {
    const parsed = readAll(
      'Whenever you sacrifice another creature, exile it. If that creature was a token, put a +1/+1 counter on ~.\nWhen ~ leaves the battlefield, return each card exiled with it to the battlefield under your control.',
      'creature',
      ['Human'],
    );
    expect(parsed.abilities[0]).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'permanentSacrificed', by: 'you' },
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'exile', objects: { kind: 'triggerSubject' }, linked: true },
          {
            kind: 'conditional',
            condition: {
              kind: 'objectMatches',
              of: { kind: 'triggerSubject' },
              filter: { token: true },
            },
            effect: { kind: 'addCounters', counter: '+1/+1' },
          },
        ],
      },
    });
    expect(parsed.abilities[1]).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'leavesBattlefield', what: { kind: 'this' } },
      effect: {
        kind: 'moveToZone',
        objects: { kind: 'linkedExile' },
        to: 'battlefield',
        controller: 'you',
      },
    });
  });

  test('the token test alone reads in a dies trigger (SYNTHETIC)', () => {
    const parsed = readAll(
      'Whenever another creature you control dies, if that creature was a token, you gain 1 life.',
      'creature',
    );
    expect(parsed.abilities[0]).toMatchObject({
      interveningIf: { kind: 'subjectMatches', filter: { token: true } },
    });
  });

  test.each([
    'Whenever you sacrifice another creature, exile it. If that creature was a token card, put a +1/+1 counter on ~.',
    'Whenever you sacrifice another creature, exile it. If that creature was not a token, put a +1/+1 counter on ~.',
    'Whenever you sacrifice another creature, exile it. If that creature was a token or a Zombie, put a +1/+1 counter on ~.',
  ])('another wording is dropped, never half read (SYNTHETIC): %s', (text) => {
    NOT_READ(text, ['Human']);
  });

  test.each([
    'Whenever you sacrifice another creature, exile it.\nWhen ~ leaves the battlefield, return each card exiled with it to the battlefield.',
    "Whenever you sacrifice another creature, exile it.\nWhen ~ leaves the battlefield, return each card exiled with it to the battlefield under its owner's control.",
    'Whenever you sacrifice another creature, exile it.\nWhen ~ leaves the battlefield, return a card exiled with it to the battlefield under your control.',
  ])('another return of a linked exile is dropped (SYNTHETIC): %s', (text) => {
    const parsed = read(text, 'creature', ['Human']);
    expect(parsed.unparsed.length).toBeGreaterThan(0);
  });
});
