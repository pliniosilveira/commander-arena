import { describe, expect, test } from 'vitest';
import { importCard } from '../src/index';
import { syntheticCard, syntheticFace } from './convert-helpers';
import { creature, instant, multi } from './convert-layout-helpers';

// Scryfall sends `colors` for the faces of transform and modal double-faced cards, but not for the faces of
// split and Adventure cards (nor flip cards): the data has an empty list there and the colors are the ones
// of the mana cost (CR 202.2). The importer must not make such a face colorless.
describe('the colors of a face whose data lists none', () => {
  test('an Adventure card: each half has the colors of its own mana cost', () => {
    const card = importCard(
      multi('adventure', [
        creature('SYNTHETIC Borrower', { manaCost: '{1}{U}{U}', colors: [] }),
        instant('SYNTHETIC Theft', 'You gain 1 life.', {
          manaCost: '{1}{U}',
          typeLine: 'Instant — Adventure',
          colors: [],
        }),
      ]),
    );
    expect(card.definition.faces.map((face) => face.colors)).toEqual([['U'], ['U']]);
  });

  test('a split card: each half has its own colors, a gold half has both', () => {
    const card = importCard(
      multi('split', [
        instant('SYNTHETIC Burn', 'You gain 1 life.', { manaCost: '{R}', colors: [] }),
        instant('SYNTHETIC Chill', 'You gain 1 life.', { manaCost: '{1}{W}{B}', colors: [] }),
      ]),
    );
    expect(card.definition.faces.map((face) => face.colors)).toEqual([['R'], ['W', 'B']]);
  });

  test('a hybrid symbol gives both colors, a Phyrexian symbol its color, generic and X none', () => {
    const faces = (manaCost: string) =>
      importCard(
        syntheticCard({
          name: 'SYNTHETIC Hybrid',
          manaCost,
          typeLine: 'Creature — Bear',
          power: '1',
          toughness: '1',
          colors: [],
        }),
      ).definition.faces[0]?.colors;
    expect(faces('{G/W}{G/W}')).toEqual(['W', 'G']);
    expect(faces('{2/B}')).toEqual(['B']);
    expect(faces('{R/P}{X}{3}')).toEqual(['R']);
  });

  test('a face with colors in the data keeps them, a colorless cost gives none', () => {
    const indicator = importCard(
      syntheticCard({
        name: 'SYNTHETIC Indicator',
        manaCost: '',
        typeLine: 'Creature — Bear',
        power: '1',
        toughness: '1',
        colors: ['G'],
      }),
    );
    expect(indicator.definition.faces[0]?.colors).toEqual(['G']);
    const artifact = importCard(
      syntheticCard({
        name: 'SYNTHETIC Rock',
        manaCost: '{2}',
        typeLine: 'Artifact',
        colors: [],
      }),
    );
    expect(artifact.definition.faces[0]?.colors).toEqual([]);
    expect(syntheticFace({}).colors).toEqual([]);
  });

  test('a devoid face stays colorless', () => {
    const card = importCard(
      syntheticCard({
        name: 'SYNTHETIC Drifter',
        manaCost: '{3}{U}',
        typeLine: 'Creature — Eldrazi',
        oracleText: 'Devoid',
        power: '3',
        toughness: '3',
        colors: [],
      }),
    );
    expect(card.definition.faces[0]?.colors).toEqual([]);
  });
});
