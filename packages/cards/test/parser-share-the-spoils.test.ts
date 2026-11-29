// Share the Spoils: "whenever an opponent loses the game", the permission of the player whose turn it is to play one card from among the cards exiled with ~, and the reflexive "When they do,
// exile the top card of their library". The real text of the golden corpus, the nodes it lowers to (the same as the SYNTHETIC card of the engine, whose scenario tests run them in games of three
// seats: packages/engine/test/scenario-xx-share-spoils.test.ts), and near misses the grammar must not read.
import { readFileSync } from 'node:fs';
import { syntheticCard } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const REAL =
  "When ~ enters and whenever an opponent loses the game, exile the top card of each player's library.\nDuring each player's turn, that player may play a land or cast a spell from among cards exiled with ~, and they may spend mana as though it were mana of any color to cast that spell. When they do, exile the top card of their library.";

describe('the real card of the golden corpus is supported', () => {
  const cards = parseGolden(
    readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
  );

  test('Share the Spoils imports as supported with nothing left unparsed', () => {
    const card = cards.find((c) => c.name === 'Share the Spoils');
    if (card === undefined) throw new Error('Share the Spoils is not in the golden corpus');
    const { support } = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
    expect({ status: support.status, unparsed: support.unparsed }).toEqual({
      status: 'supported',
      unparsed: [],
    });
  });
});

describe('the lines lower to the nodes the engine runs', () => {
  test('the two real abilities lower to the abilities of the SYNTHETIC card of the engine tests', () => {
    const parsed = readAll(REAL, 'enchantment');
    const face = syntheticCard('SYNTHETIC Spoils Keeper').faces[0];
    expect(parsed.abilities).toEqual(face?.abilities);
  });

  test('without the mana rider and the reflexive sentence only the permission is lowered', () => {
    const parsed = readAll(
      "During each player's turn, that player may play a land or cast a spell from among cards exiled with ~.\nWhen ~ enters, exile the top card of each player's library.",
      'enchantment',
    );
    expect(parsed.abilities).toEqual([
      {
        kind: 'static',
        static: { kind: 'playFromLinkedExile', turnPlayer: {} },
      },
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
        effect: { kind: 'exileTop', count: 1, from: { kind: 'eachPlayer' }, linked: true },
      },
    ]);
  });

  test('"whenever you lose the game" and "whenever a player loses the game" lower with their player', () => {
    for (const [words, who] of [
      ['you', 'you'],
      ['a player', 'any'],
      ['an opponent', 'opponent'],
    ] as const) {
      const verb = words === 'you' ? 'lose' : 'loses';
      const parsed = readAll(`Whenever ${words} ${verb} the game, you gain 1 life.`, 'enchantment');
      expect(parsed.abilities).toEqual([
        {
          kind: 'triggered',
          trigger: { kind: 'losesGame', who },
          effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
        },
      ]);
    }
  });
});

describe('near misses are not read', () => {
  test.each([
    // Not "each player's turn": the permission would be another one.
    'During your turn, that player may play a land or cast a spell from among cards exiled with ~, and they may spend mana as though it were mana of any color to cast that spell.',
    "During each player's turn, that player may play a land and cast a spell from among cards exiled with ~.",
    "During each player's turn, that player may play cards exiled with ~.",
    // The reflexive sentence is the one of the card only.
    "During each player's turn, that player may play a land or cast a spell from among cards exiled with ~. When they do, draw a card.",
    // Another rider on the mana.
    "During each player's turn, that player may play a land or cast a spell from among cards exiled with ~, and they may spend mana as though it were mana of any type to cast that spell.",
    'Whenever each opponent loses the game, you gain 1 life.',
    'Whenever an opponent wins the game, you gain 1 life.',
  ])('%s', (text) => {
    expect(dropped(text, 'enchantment').text).toContain(text.slice(0, 20));
  });
});
