// The Graveyard Overdrive deck (issue 116), the Tarmogoyf token: the REAL Oracle text of Tarmogoyf Nest and of the second ability of Disa the Restless (the corpus's golden.jsonl, taken from
// the issue) goes through the grammar and is played through applyAction. The token's characteristics are those of the reminder text of Tarmogoyf Nest. Disa's first ability (a Lhurgoyf card
// put into a graveyard from anywhere but the battlefield) is not read, so Disa is imported here with only her second line.
import { readFileSync } from 'node:fs';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function imp(name: string, text?: string) {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const stored = fromGoldenCard(card);
  const [face, ...rest] = stored.faces;
  if (face === undefined) throw new Error(`${name} has no face`);
  return importCard(
    text === undefined ? stored : { ...stored, faces: [{ ...face, oracleText: text }, ...rest] },
    undefined,
    NO_OVERRIDES,
  );
}

const NEST = imp('Tarmogoyf Nest');
const DISA = imp(
  'Disa the Restless',
  'Whenever one or more creatures you control deal combat damage to a player, create a Tarmogoyf token.',
);

describe('Tarmogoyf Nest: enchanted land has "{1}{G}, {T}: Create a Tarmogoyf token."', () => {
  test('it is supported', () => {
    expect(NEST.support.unparsed).toEqual([]);
    expect(NEST.support.status).toBe('supported');
  });

  test('the land makes a Tarmogoyf: a {1}{G} green Lhurgoyf creature, 0/1 with empty graveyards', () => {
    const g = scenario()
      .define(NEST.definition)
      .seat(0)
      .hand(NEST.definition.name)
      .battlefield('Forest', { count: 6 })
      .library('Plains', 'Plains')
      .seat(1)
      .library('Plains', 'Plains')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(NEST.definition.name, { targets: ['Forest[5]'], pay: true });
    g.passAll();
    g.act(0).activate('Forest[5]', { pay: true });
    g.passAll();
    g.expect.derived('Tarmogoyf', { types: ['creature'], subtypes: ['Lhurgoyf'], colors: ['G'] });
    g.expect.pt('Tarmogoyf', 0, 1);
    g.expect.invariants();
  });
});

describe('Disa the Restless: a Tarmogoyf token when creatures deal combat damage to a player', () => {
  test('it is supported with only that line', () => {
    expect(DISA.support.unparsed).toEqual([]);
    expect(DISA.support.status).toBe('supported');
  });

  test('one token however many creatures hit, and its size follows the graveyards of all players', () => {
    const g = scenario({ seats: 3 })
      .define(DISA.definition)
      .seat(0)
      .battlefield(DISA.definition.name, 'Grizzly Bears')
      .library('Plains', 'Plains')
      .seat(1)
      .graveyard('Lightning Bolt')
      .library('Plains', 'Plains')
      .seat(2)
      .graveyard('Forest')
      .library('Plains', 'Plains')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack([DISA.definition.name, 'Grizzly Bears'], { player: 1 });
    g.advanceTo('combatDamage');
    g.passAll();
    expect(g.find({ name: 'Tarmogoyf', zone: 'battlefield', seat: 0 })).toHaveLength(1);
    // An instant (seat 1) and a land (seat 2): two card types.
    g.expect.pt('Tarmogoyf', 2, 3);
    g.expect.invariants();
  });
});
