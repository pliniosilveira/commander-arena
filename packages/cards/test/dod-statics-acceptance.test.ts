// The statics and equipment group of the Dungeons of Death deck (issue 184): the real Oracle text of the golden corpus lowers, through the grammar, to the nodes the engine's
// SYNTHETIC cards of the group (`packages/engine/src/cards/fixtures/synthetic-dod-statics.ts`) are tested with. Immovable Rod and Midnight Pathlighter also venture into the
// dungeon (`parser-venture.test.ts`); with both groups in, every ability of the two cards is read.
import { readFileSync } from 'node:fs';
import { type Ability, syntheticCard, validateCard } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const corpus = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function imported(name: string) {
  const card = corpus.find((entry) => entry.name === name);
  if (card === undefined) throw new Error(`${name}: missing from the golden corpus`);
  return importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
}

const abilitiesOf = (name: string): readonly Ability[] =>
  imported(name).definition.faces[0]?.abilities ?? [];

const syntheticAbilities = (name: string): readonly Ability[] =>
  syntheticCard(name).faces[0]?.abilities ?? [];

describe('supported through the grammar, without fixture overrides', () => {
  test.each([
    'Cataclysmic Gearhulk',
    'Eternal Dragon',
    'Minimus Containment',
    'Wand of Orcus',
    'Immovable Rod',
    'Midnight Pathlighter',
  ])('%s', (name) => {
    const card = imported(name);
    expect(card.support.unparsed, name).toEqual([]);
    expect(card.support.reasons, name).toEqual([]);
    expect(card.support.status, name).toBe('supported');
    expect(validateCard(card.definition), name).toEqual([]);
  });
});

describe('the abilities lower to the nodes the engine tests', () => {
  test('Cataclysmic Gearhulk: each player keeps four nonland permanents', () => {
    expect(abilitiesOf('Cataclysmic Gearhulk')).toContainEqual(
      syntheticAbilities('SYNTHETIC Culling Hulk')[0],
    );
  });

  test('Eternal Dragon: the return from the graveyard during your upkeep', () => {
    expect(abilitiesOf('Eternal Dragon')).toContainEqual(
      syntheticAbilities('SYNTHETIC Upkeep Dragon')[0],
    );
  });

  test('Minimus Containment: a Treasure artifact with the mana ability and nothing else', () => {
    expect(abilitiesOf('Minimus Containment')).toEqual(
      syntheticAbilities('SYNTHETIC Treasure Prison'),
    );
  });

  test('Wand of Orcus: "attacks or blocks" are two triggers, each giving deathtouch to the equipped creature and the Zombies you control', () => {
    const grant = {
      kind: 'sequence',
      effects: [
        {
          kind: 'grantKeyword',
          objects: { kind: 'attached' },
          keyword: { kind: 'deathtouch' },
          duration: 'untilEndOfTurn',
        },
        {
          kind: 'grantKeyword',
          objects: {
            kind: 'each',
            filter: { zone: 'battlefield', subtypes: ['Zombie'], controller: 'you' },
          },
          keyword: { kind: 'deathtouch' },
          duration: 'untilEndOfTurn',
        },
      ],
    };
    const abilities = abilitiesOf('Wand of Orcus');
    for (const event of ['attacks', 'blocks']) {
      expect(abilities).toContainEqual({
        kind: 'triggered',
        trigger: { kind: event, what: { kind: 'attached' } },
        effect: grant,
      });
    }
  });

  test('Immovable Rod: the hold for as long as it remains tapped', () => {
    const rod = imported('Immovable Rod');
    for (const ability of syntheticAbilities('SYNTHETIC Holding Rod')) {
      expect(rod.definition.faces[0]?.abilities).toContainEqual(ability);
    }
  });

  test('Midnight Pathlighter: the blocking restriction', () => {
    const pathlighter = imported('Midnight Pathlighter');
    expect(pathlighter.definition.faces[0]?.abilities).toContainEqual(
      syntheticAbilities('SYNTHETIC Pathlighter')[0],
    );
  });
});
