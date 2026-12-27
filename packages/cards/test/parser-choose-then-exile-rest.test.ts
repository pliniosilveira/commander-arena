// "Choose a target, then exile all other creatures" (SYNTHETIC): "other" leaves out the chosen creature (CR 115.1, 608.2c).
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const spell = (oracleText: string) =>
  importCard(
    fromGoldenCard({
      oracleId: 'synthetic',
      name: 'SYNTHETIC Spare One',
      layout: 'normal',
      colorIdentity: [],
      edhrecRank: null,
      faces: [
        {
          name: 'SYNTHETIC Spare One',
          manaCost: '{2}',
          typeLine: 'Sorcery',
          oracleText,
          power: null,
          toughness: null,
          loyalty: null,
          defense: null,
          colors: [],
        },
      ],
      source: 'SYNTHETIC',
    }),
    undefined,
    NO_OVERRIDES,
  ).definition.faces[0]?.spell;

describe('the creature chosen is left out of "all other creatures"', () => {
  test.each([
    'Choose up to one target creature, then exile all other creatures.',
    'Choose target creature. Exile all other creatures.',
  ])('%s', (text) => {
    expect(spell(text)?.effect).toEqual({
      kind: 'exile',
      objects: {
        kind: 'each',
        filter: { zone: 'battlefield', types: ['creature'] },
        except: { kind: 'target', id: 't1' },
      },
    });
  });

  test('with no chosen target, "other" keeps its usual meaning', () => {
    expect(spell('Exile all other creatures.')?.effect).toEqual({
      kind: 'exile',
      objects: { kind: 'each', filter: { zone: 'battlefield', types: ['creature'], other: true } },
    });
  });
});
