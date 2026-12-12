// "You may reveal the first card you draw each turn as you draw it." and "Whenever you reveal an instant or sorcery card this way, ..." (Inquisitor Eisenhorn; CR 701.20a,
// 121.1, 603.2). The real line is the card's Oracle text (in the golden corpus); every other line is SYNTHETIC, among them the near misses. That the engine runs what is lowered is in
// packages/engine/test/scenario-xx-reveal-first-draw.test.ts.
import { describe, expect, test } from 'vitest';
import { dropped, read, readAll, withoutFeature } from './parser-p5-helpers';

const REVEAL = 'You may reveal the first card you draw each turn as you draw it.';
const TOKEN = 'create Cherubael, a legendary 4/4 black Demon creature token with flying.';
const EISENHORN = `${REVEAL} Whenever you reveal an instant or sorcery card this way, ${TOKEN}`;

describe('the static ability', () => {
  test('the real line lowers to revealFirstDraw', () => {
    expect(readAll(REVEAL, 'creature').abilities).toEqual([
      { kind: 'static', static: { kind: 'revealFirstDraw' } },
    ]);
  });

  test.each([
    'You may reveal the first two cards you draw each turn as you draw them.',
    'You may reveal the first card you draw this turn as you draw it.',
    'You may reveal the first card you draw each turn as you draw it if you control a Swamp.',
    'You may reveal the first card an opponent draws each turn as they draw it.',
    'You may reveal the first card you draw each turn.',
  ])('stays unread: %s', (text) => {
    expect(read(text, 'creature').unparsed).toHaveLength(1);
  });
});

describe('the linked triggered ability', () => {
  test('an instant or sorcery card is a filter on the card revealed, and the named legendary token is made', () => {
    const parsed = readAll(
      `Whenever you reveal an instant or sorcery card this way, ${TOKEN}`,
      'creature',
    );
    expect(parsed.abilities).toMatchObject([
      {
        kind: 'triggered',
        trigger: {
          kind: 'revealsDrawn',
          who: 'you',
          filter: { anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }] },
        },
        effect: {
          kind: 'createToken',
          token: {
            kind: 'custom',
            definition: {
              name: 'Cherubael',
              supertypes: ['legendary'],
              types: ['creature'],
              subtypes: ['Demon'],
              colors: ['B'],
              power: 4,
              toughness: 4,
            },
          },
        },
      },
    ]);
  });

  test('"a card" has no filter', () => {
    const parsed = readAll('Whenever you reveal a card this way, you gain 1 life.', 'creature');
    expect(parsed.abilities).toMatchObject([
      { kind: 'triggered', trigger: { kind: 'revealsDrawn', who: 'you' } },
    ]);
    expect(JSON.stringify(parsed.abilities)).not.toContain('"filter"');
  });

  test.each([
    'Whenever you reveal an instant or sorcery card, you gain 1 life.',
    'Whenever you reveal a nonland card this way, you gain 1 life.',
    'Whenever you reveal cards this way, you gain 1 life.',
  ])('stays unread: %s', (text) => {
    expect(read(text, 'creature').unparsed).toHaveLength(1);
  });
});

describe('the two sentences of one paragraph are two abilities (CR 607.2, 603.2)', () => {
  test('the card reads completely: the static, the linked trigger, then its own', () => {
    const parsed = readAll(
      `${EISENHORN}\nWhenever ~ deals combat damage to a player, investigate that many times.`,
      'creature',
    );
    expect(parsed.abilities.map((a) => a.kind)).toEqual(['static', 'triggered', 'triggered']);
  });

  test('a trigger of another kind in the same paragraph is not split off', () => {
    const first = dropped(`${REVEAL} Whenever you draw a card, you gain 1 life.`, 'creature');
    expect(first.text).toContain('Whenever you draw a card');
  });
});

describe('a feature the engine lacks is named, and the line is dropped whole', () => {
  test.each([
    ['static:revealFirstDraw', REVEAL],
    ['trigger:revealsDrawn', 'Whenever you reveal a card this way, you gain 1 life.'],
  ] as const)('without %s', (ref, text) => {
    const missing = withoutFeature(ref, text, 'creature');
    expect(missing).toMatchObject({ reason: 'notRunnable' });
    expect(missing.needs).toContain(ref);
  });
});
