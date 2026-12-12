// Donal, Herald of Wings (deck support issue 178; CR 707.10, 707.9b, 707.10f, 603.2h, 601.2i): the REAL Oracle text of the golden corpus goes through the grammar with no override and is played in
// an engine scenario with 3 seats. The creature spells are SYNTHETIC.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const DONAL = real('Donal, Herald of Wings');
const FLYER_A = 'SYNTHETIC Parsed Sky Bird A';
const FLYER_B = 'SYNTHETIC Parsed Sky Bird B';
const flyer = (name: string) =>
  parsed(name, 'Creature — Bird', 'Flying', {
    manaCost: '{U}',
    power: '4',
    toughness: '4',
    colors: ['U'],
  });

const build = () =>
  scenario({ seats: 3 })
    .define(DONAL)
    .define(flyer(FLYER_A))
    .define(flyer(FLYER_B))
    .seat(0)
    .library(...Array.from({ length: 12 }, () => 'Island'))
    .hand(FLYER_A, FLYER_B)
    .battlefield(DONAL.name)
    .battlefield('Island', { count: 4 })
    .seat(1)
    .library(...Array.from({ length: 12 }, () => 'Island'))
    .seat(2)
    .library(...Array.from({ length: 12 }, () => 'Island'))
    .at('precombatMain', { active: 0 })
    .build();

describe('Donal, Herald of Wings', () => {
  test('is valid', () => expect(validateCard(DONAL)).toEqual([]));

  test('copies a flying creature spell as a 1/1 Spirit token, once each turn (3 seats)', () => {
    const g = build();
    g.act(0).cast(FLYER_A, { pay: true });
    g.passAll();
    g.act(0).accept();
    g.passAll();
    const tokens = Object.values(g.state.objects).filter(
      (o) => o.token !== null && o.zone === 'battlefield',
    );
    expect(tokens).toHaveLength(1);
    g.expect.zone(FLYER_A, 'battlefield', { seat: 0 });
    g.act(0).cast(FLYER_B, { pay: true });
    g.passAll();
    g.expect.pending('priority');
    expect(
      Object.values(g.state.objects).filter((o) => o.token !== null && o.zone === 'battlefield'),
    ).toHaveLength(1);
    g.expect.invariants();
  });
});
