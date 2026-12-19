// Glarb, Calamity's Augur and Grolnok, the Omnivore: the real texts of the golden corpus import as supported, each face lowers to the abilities of the SYNTHETIC card of the
// engine tests (packages/engine/test/scenario-xx-frog-zones.test.ts runs them in games of three and four seats), and near misses are not read.
import { readFileSync } from 'node:fs';
import { syntheticCard } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const GLARB = [
  'Deathtouch',
  'You may look at the top card of your library any time.',
  'You may play lands and cast spells with mana value 4 or greater from the top of your library.',
  '{T}: Surveil 2.',
].join('\n');
const GROLNOK = [
  'Whenever a Frog you control attacks, mill three cards.',
  'Whenever a permanent card is put into your graveyard from your library, exile it with a croak counter on it.',
  'You may play lands and cast spells from among cards you own in exile with croak counters on them.',
].join('\n');

describe('the real cards of the golden corpus are supported', () => {
  const cards = parseGolden(
    readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
  );
  test.each(["Glarb, Calamity's Augur", 'Grolnok, the Omnivore'])('%s', (name) => {
    const card = cards.find((c) => c.name === name);
    if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
    const { support } = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
    expect({ status: support.status, unparsed: support.unparsed }).toEqual({
      status: 'supported',
      unparsed: [],
    });
  });
});

describe('the lines lower to the nodes the engine runs', () => {
  test("Glarb, Calamity's Augur lowers to the abilities of SYNTHETIC Augur Frog", () => {
    const parsed = readAll(GLARB, 'creature', ['Frog', 'Wizard', 'Noble']);
    expect(parsed.abilities).toEqual(syntheticCard('SYNTHETIC Augur Frog').faces[0]?.abilities);
  });

  test('Grolnok, the Omnivore lowers to the abilities of SYNTHETIC Omnivore Frog', () => {
    const parsed = readAll(GROLNOK, 'creature', ['Frog']);
    expect(parsed.abilities).toEqual(syntheticCard('SYNTHETIC Omnivore Frog').faces[0]?.abilities);
  });

  test('"mana value 3 or less" is read as the other direction, and the lands stay any land', () => {
    const parsed = readAll(
      'You may play lands and cast spells with mana value 3 or less from the top of your library.',
      'creature',
    );
    expect(parsed.abilities).toEqual([
      { kind: 'static', static: { kind: 'playLandsFromTopOfLibrary' } },
      {
        kind: 'static',
        static: {
          kind: 'castFromTopOfLibrary',
          spells: { manaValue: { cmp: 'atMost', value: 3 } },
        },
      },
    ]);
  });
});

describe('near misses are not read', () => {
  test.each([
    'You may play lands and cast spells with power 4 or greater from the top of your library.',
    'You may play lands and cast spells with mana value 4 or greater from the top of your graveyard.',
    'You may play lands and cast spells from among cards you exiled with croak counters on them.',
    'You may play lands and cast noncreature spells from among cards you own in exile with croak counters on them.',
    'You may play lands and cast spells from among cards you own in exile with +1/+1 counters on them.',
    'Whenever a nonpermanent card is put into your graveyard from your library, exile it with a croak counter on it.',
  ])('%s', (text) => {
    expect(dropped(text, 'creature').text).toContain(text.slice(0, 20));
  });
});
