// Urza's Saga (top 500 by popularity): the three chapter lines read through the whole pipeline, the nodes they lower to, and the near misses the grammar must not read. The engine runs
// what is lowered in packages/engine/test/scenario-xx-saga-grants.test.ts and packages/cards/test/convert-grammar-engine-urza-saga.test.ts.
//   I — This Saga gains "{T}: Add {C}."
//   II — This Saga gains "{2}, {T}: Create a 0/0 colorless Construct artifact creature token with 'This token gets +1/+1 for each artifact you control.'"
//   III — Search your library for an artifact card with mana cost {0} or {1}, put it onto the battlefield, then shuffle.
// Pins: CR 611.2a and 613.1f (a grant with no duration), CR 605.1a and 602.1 (a mana ability and an activated ability given), CR 202.1 and 107.4a (a mana cost, symbol for symbol).
import { describe, expect, test } from 'vitest';
import { read, readAll, withoutFeature } from './parser-p5-helpers';

const abilities = (text: string) => readAll(text, 'enchantment', ['Saga']).abilities;

const MANA = 'I — ~ gains "{T}: Add {C}."';
const TOKEN =
  'II — ~ gains "{2}, {T}: Create a 0/0 colorless Construct artifact creature token with \'~ gets +1/+1 for each artifact you control.\'"';
const SEARCH =
  'III — Search your library for an artifact card with mana cost {0} or {1}, put it onto the battlefield, then shuffle.';

describe('chapter I: "~ gains "{T}: Add {C}."" (CR 605.1a, 613.1f)', () => {
  test('is a grant for good of a mana ability to this permanent', () => {
    expect(abilities(MANA)).toEqual([
      {
        kind: 'triggered',
        trigger: { kind: 'chapter', from: 1, to: 1 },
        effect: {
          kind: 'grantAbility',
          objects: { kind: 'this' },
          abilities: [
            {
              kind: 'mana',
              cost: [{ kind: 'tap' }],
              production: { kind: 'fixed', mana: ['C'] },
            },
          ],
          duration: 'permanent',
        },
      },
    ]);
  });

  test.each([
    ['a duration', 'I — ~ gains "{T}: Add {C}." until end of turn'],
    ['"has"', 'I — ~ has "{T}: Add {C}."'],
    ['no period inside the quote', 'I — ~ gains "{T}: Add {C}"'],
    ['a keyword with it', 'I — ~ gains flying and "{T}: Add {C}."'],
    ['a group', 'I — Lands you control gain "{T}: Add {C}."'],
    ['a target', 'I — Target land gains "{T}: Add {C}."'],
  ])('is not read with %s (SYNTHETIC)', (_what, text) => {
    expect(read(text, 'enchantment', ['Saga']).abilities).not.toContainEqual(
      expect.objectContaining({
        effect: expect.objectContaining({ kind: 'grantAbility', duration: 'permanent' }),
      }),
    );
  });
});

describe('chapter II: "~ gains "{2}, {T}: Create a ... Construct ... token with ..."" (CR 602.1, 111.4)', () => {
  test('is a grant for good of an activated ability that makes a token with its own static ability', () => {
    const [chapter] = abilities(TOKEN);
    expect(chapter).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'chapter', from: 2, to: 2 },
      effect: { kind: 'grantAbility', objects: { kind: 'this' }, duration: 'permanent' },
    });
    const granted =
      chapter?.kind === 'triggered' && chapter.effect.kind === 'grantAbility'
        ? chapter.effect.abilities[0]
        : undefined;
    expect(granted).toMatchObject({
      kind: 'activated',
      cost: [{ kind: 'mana', symbols: ['2'] }, { kind: 'tap' }],
      effect: {
        kind: 'createToken',
        count: 1,
        token: {
          kind: 'custom',
          definition: {
            name: 'Construct',
            types: ['artifact', 'creature'],
            subtypes: ['Construct'],
            colors: [],
            power: 0,
            toughness: 0,
          },
        },
      },
    });
    // The token's own ability counts the artifacts its controller has, at every moment (CR 611.3a).
    expect(JSON.stringify(granted)).toContain(
      '"abilities":[{"kind":"static","static":{"kind":"modifyPt","subject":{"kind":"this"},"power":{"kind":"countOf","filter":{"types":["artifact"],"controller":"you"}},"toughness":{"kind":"countOf","filter":{"types":["artifact"],"controller":"you"}}}}]',
    );
  });

  test('a granted ability that is not a mana ability is not read as one, and the reverse', () => {
    const [draw] = abilities('II — ~ gains "{1}, {T}: Draw a card."');
    expect(draw).toMatchObject({
      effect: { kind: 'grantAbility', abilities: [{ kind: 'activated' }], duration: 'permanent' },
    });
  });

  test.each([
    ["a triggered ability is the other rule's", 'II — ~ gains "When ~ dies, draw a card."'],
    ['two abilities', 'II — ~ gains "{T}: Add {C}." and "{1}, {T}: Draw a card."'],
    ['a pronoun with a duration', 'II — It gains "{1}, {T}: Draw a card." until end of turn'],
  ])('%s is not a permanent activated grant (SYNTHETIC)', (_what, text) => {
    expect(JSON.stringify(read(text, 'enchantment', ['Saga']).abilities)).not.toContain(
      '"kind":"activated"',
    );
  });
});

describe('chapter III: "an artifact card with mana cost {0} or {1}" (CR 701.23, 202.1, 107.4a)', () => {
  test('is a search whose filter lists the costs, not a mana value', () => {
    expect(abilities(SEARCH)).toEqual([
      {
        kind: 'triggered',
        trigger: { kind: 'chapter', from: 3, to: 3 },
        effect: {
          kind: 'search',
          player: { kind: 'you' },
          filter: { types: ['artifact'], manaCostOneOf: [['0'], ['1']] },
          max: 1,
          destinations: [{ zone: 'battlefield', count: 1 }],
          reveal: false,
          shuffle: true,
        },
      },
    ]);
  });

  test.each([
    ['one cost', 'an artifact card with mana cost {1}', [['1']]],
    ['a cost of two symbols', 'a creature card with mana cost {1}{G}', [['1', 'G']]],
    ['three costs', 'an artifact card with mana cost {0}, {1}, or {2}', [['0'], ['1'], ['2']]],
  ])('%s (SYNTHETIC)', (_what, noun, costs) => {
    const [chapter] = abilities(
      `III — Search your library for ${noun}, put it onto the battlefield, then shuffle.`,
    );
    expect(chapter?.kind === 'triggered' && chapter.effect).toMatchObject({
      kind: 'search',
      filter: { manaCostOneOf: costs },
    });
  });

  test.each([
    'an artifact card with mana value 1',
    'an artifact card with mana value 1 or less',
    'an artifact card with mana cost 1',
    'an artifact card with mana cost {Q}',
    'an artifact card with mana cost {0}, {1} or {2}',
    'artifact cards with mana cost {0} or {1}',
  ])('"%s" is not a search for a mana cost (SYNTHETIC)', (noun) => {
    const parsed = read(
      `III — Search your library for ${noun}, put it onto the battlefield, then shuffle.`,
      'enchantment',
      ['Saga'],
    );
    expect(JSON.stringify(parsed.abilities)).not.toContain('manaCostOneOf');
  });
});

describe('a line whose engine feature is not listed is recognised, not runnable (D-068)', () => {
  test.each([
    ['selector:manaCostOneOf', SEARCH],
    ['effect:grantAbility', MANA],
    ['effect:grantAbility', TOKEN],
  ])('without %s: %s', (ref, text) => {
    const missing = withoutFeature(ref, text, 'enchantment', ['Saga']);
    expect(missing).toMatchObject({ reason: 'notRunnable' });
    expect(missing.needs).toContain(ref);
  });
});
