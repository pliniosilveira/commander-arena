// Haldan, Avid Arcanist: "You may play lands and cast noncreature spells from among cards you exiled that have fetch counters on them, and you may spend mana as though it were mana of any
// color to cast those spells." The real text of the golden corpus, the node it lowers to (the same as the SYNTHETIC card of the engine, whose scenario tests run it in games of three seats:
// packages/engine/test/scenario-xx-exiled-by-you.test.ts), and near misses the grammar must not read.
import { readFileSync } from 'node:fs';
import { syntheticCard } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const REAL =
  'You may play lands and cast noncreature spells from among cards you exiled that have fetch counters on them, and you may spend mana as though it were mana of any color to cast those spells.';

describe('the real card of the golden corpus is supported', () => {
  const cards = parseGolden(
    readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
  );

  test('Haldan, Avid Arcanist imports as supported with nothing left unparsed', () => {
    const card = cards.find((c) => c.name === 'Haldan, Avid Arcanist');
    if (card === undefined) throw new Error('Haldan, Avid Arcanist is not in the golden corpus');
    const { support } = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
    expect({ status: support.status, unparsed: support.unparsed }).toEqual({
      status: 'supported',
      unparsed: [],
    });
  });
});

describe('the line lowers to the node the engine runs', () => {
  test('the real ability lowers to the ability of the SYNTHETIC card of the engine tests', () => {
    const parsed = readAll(REAL, 'creature');
    const face = syntheticCard('SYNTHETIC Arcanist Scribe').faces[0];
    expect(parsed.abilities).toEqual(face?.abilities);
  });

  test('another kind of counter is read as it is', () => {
    const parsed = readAll(REAL.replace('fetch', 'void'), 'creature');
    expect(parsed.abilities).toEqual([
      {
        kind: 'static',
        static: { kind: 'playFromExiledByYou', counter: 'void', anyManaColor: true },
      },
    ]);
  });
});

describe('near misses are not read', () => {
  test.each([
    // The rider on the mana and the period are part of the line.
    REAL.slice(0, -1),
    REAL.replace(
      ', and you may spend mana as though it were mana of any color to cast those spells',
      '',
    ),
    // Not noncreature spells, not the cards of the player, not the cards exiled with the permanent.
    REAL.replace('noncreature spells', 'spells'),
    REAL.replace('noncreature spells', 'creature spells'),
    REAL.replace('you exiled', 'you own'),
    REAL.replace('you exiled', 'exiled with ~'),
    // A kind of counter is a word of its own.
    REAL.replace('fetch counters', 'counters'),
    REAL.replace('fetch counters', '+1/+1 counters'),
    REAL.replace('fetch counters', 'a fetch counter').replace('those spells', 'that spell'),
    // Another mana rider.
    REAL.replace('any color', 'any type'),
  ])('%s', (text) => {
    expect(dropped(text, 'creature').text).toContain(text.slice(0, 20));
  });
});
