// "Search your library for an artifact card with mana value 2" (Tribute Mage; CR 701.23, 202.3) through the whole pipeline.
import { describe, expect, test } from 'vitest';
import { read, readAll } from './parser-p5-helpers';

const TEXT =
  'When ~ enters, you may search your library for an artifact card with mana value 2, reveal that card, put it into your hand, then shuffle.';

describe('a search for a card with an exact mana value', () => {
  test('the engine search carries the mana value of the card', () => {
    const [ability] = readAll(TEXT, 'creature', ['Wizard']).abilities;
    expect(JSON.stringify(ability)).toContain('"manaValue":{"cmp":"equal","value":2}');
  });

  test.each([
    TEXT.replace('mana value 2', 'mana value 2 or less'),
    TEXT.replace('mana value 2', 'mana value X'),
    TEXT.replace('an artifact card', 'artifact cards'),
  ])('another wording is not read as an exact value (SYNTHETIC): %s', (text) => {
    expect(JSON.stringify(read(text, 'creature').abilities)).not.toContain('"cmp":"equal"');
  });
});

describe('a search that puts the card Nth from the top (CR 401.7, 701.24b)', () => {
  const LTP = 'Search your library for a card, then shuffle and put that card third from the top.';

  test('the engine search puts the found card third from the top after the shuffle', () => {
    expect(JSON.stringify(readAll(LTP, 'sorcery'))).toContain(
      '"destinations":[{"zone":"library","position":3,"count":1}]',
    );
  });

  test('a search that puts the card on top is unchanged', () => {
    const parsed = readAll(
      'Search your library for a card, then shuffle and put that card on top.',
      'sorcery',
    );
    expect(JSON.stringify(parsed)).toContain('"destinations":[{"zone":"library","count":1}]');
  });
});
