// Enhanced Evolution deck (issue 198), group G1b: the two mutate triggers that read libraries, through the grammar with no override.
//  - Mindleecher (CR 406.3, 701.13, 101.4, 601.2): "exile the top card of each opponent's library face down. You may look at and play those cards for as long as they remain exiled."
//  - Auspicious Starrix (CR 701.13, 107.3c, 608.2c, 110.2a): "exile cards from the top of your library until you exile X permanent cards, where X is the number of times ~ has mutated. Put
//    those permanent cards onto the battlefield."
// The other lines are the near misses the grammar must not read. The engine runs what is lowered in scenario-enhanced-evolution-g1b.test.ts.
import { describe, expect, test } from 'vitest';
import { readAll, read as readFace } from './parser-p5-helpers';

const NOT_READ = (text: string) => {
  const parsed = readFace(text, 'creature');
  expect(parsed.abilities, text).toEqual([]);
  expect(parsed.unparsed, text).toHaveLength(1);
};

const MUTATES = { kind: 'mutates', what: { kind: 'this' } } as const;

describe('Mindleecher: "exile the top card of each opponent\'s library face down. You may look at and play those cards for as long as they remain exiled."', () => {
  test('the real line: the top card of every opponent, face down, then the permission with a look', () => {
    expect(
      readAll(
        "Whenever ~ mutates, exile the top card of each opponent's library face down. You may look at and play those cards for as long as they remain exiled.",
        'creature',
      ).abilities,
    ).toEqual([
      {
        kind: 'triggered',
        trigger: MUTATES,
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'exileTop', count: 1, from: { kind: 'eachOpponent' }, faceDown: true },
            { kind: 'mayPlay', objects: { kind: 'moved' }, lasts: 'whileExiled', lookAt: true },
          ],
        },
      },
    ]);
  });

  test('the permission is read inside the ability of a permanent, where "you may" is the sentence layer\'s', () => {
    expect(
      readAll(
        "At the beginning of your end step, exile the top card of each opponent's library face down. You may look at and play those cards for as long as they remain exiled.",
        'creature',
      ).abilities,
    ).toHaveLength(1);
  });

  test.each([
    "Whenever ~ mutates, exile the top card of each opponent's library. You may look at and play those cards for as long as they remain exiled.",
    "Whenever ~ mutates, exile the top card of each player's library face down. You may look at and play those cards for as long as they remain exiled.",
    "Whenever ~ mutates, exile the top two cards of each opponent's library face down. You may look at and play those cards for as long as they remain exiled.",
    "Whenever ~ mutates, exile the bottom card of each opponent's library face down. You may look at and play those cards this turn.",
    "Whenever ~ mutates, exile the top card of each opponent's library face down. You may play those cards for as long as they remain exiled.",
    "Whenever ~ mutates, exile the top card of each opponent's library face down. You may look at and play those cards.",
    "Whenever ~ mutates, exile the top card of each opponent's library face down. You may look at those cards for as long as they remain exiled.",
    "Whenever ~ mutates, exile the top card of each opponent's library face down. You may look at and play those cards for as long as they remain exiled, and you may spend mana as though it were mana of any type to cast those spells.",
  ])('stays unread: %s', NOT_READ);
});

describe('Auspicious Starrix: "exile cards from the top of your library until you exile X permanent cards, where X is the number of times ~ has mutated. Put those permanent cards onto the battlefield."', () => {
  const PERMANENT = {
    anyOf: [
      { types: ['artifact'] },
      { types: ['creature'] },
      { types: ['enchantment'] },
      { types: ['land'] },
      { types: ['planeswalker'] },
      { types: ['battle'] },
    ],
  };

  test('the real line: exile until X permanent cards (X the times it has mutated), only those found are put onto the battlefield', () => {
    expect(
      readAll(
        'Whenever ~ mutates, exile cards from the top of your library until you exile X permanent cards, where X is the number of times ~ has mutated. Put those permanent cards onto the battlefield.',
        'creature',
      ).abilities,
    ).toEqual([
      {
        kind: 'triggered',
        trigger: MUTATES,
        effect: {
          kind: 'sequence',
          effects: [
            {
              kind: 'exileUntilFound',
              players: { kind: 'you' },
              filter: PERMANENT,
              count: { kind: 'timesMutated' },
              onlyFound: true,
            },
            {
              kind: 'moveToZone',
              objects: { kind: 'moved' },
              to: 'battlefield',
              controller: 'you',
            },
          ],
        },
      },
    ]);
  });

  test('another amount that "where X is" defines is a count too', () => {
    const [ability] = readAll(
      "Whenever ~ attacks, exile cards from the top of your library until you exile X creature cards, where X is ~'s power. Put those creature cards onto the battlefield.",
      'creature',
    ).abilities;
    const json = JSON.stringify(ability);
    expect(json).toContain('"kind":"exileUntilFound"');
    expect(json).toContain('"onlyFound":true');
    expect(json).toContain('"count":{');
  });

  test.each([
    'Whenever ~ mutates, exile cards from the top of your library until you exile X permanent cards, where X is the number of times ~ has mutated.',
    'Whenever ~ mutates, exile cards from the top of your library until you exile X permanent cards, where X is the number of times ~ has mutated. Put those permanent cards into your hand.',
    'Whenever ~ mutates, exile cards from the top of your library until you exile X permanent cards, where X is the number of times ~ has mutated. Put those permanent cards onto the battlefield tapped.',
    'Whenever ~ mutates, exile cards from the top of your library until you exile X permanent cards, where X is the number of times ~ has mutated. Put those creature cards onto the battlefield.',
    'Whenever ~ mutates, exile cards from the top of your library until you exile X permanent cards, where X is the number of times ~ has mutated. You may put those permanent cards onto the battlefield.',
    "Whenever ~ mutates, exile cards from the top of target player's library until you exile X permanent cards, where X is the number of times ~ has mutated. Put those permanent cards onto the battlefield.",
    'Whenever ~ mutates, exile cards from the top of your library until you exile X permanent cards, where X is the number of times it has mutated. Put those permanent cards onto the battlefield.',
    'Whenever ~ mutates, exile cards from the top of your library until you exile two permanent cards. Put those permanent cards onto the battlefield.',
  ])('stays unread: %s', NOT_READ);
});
