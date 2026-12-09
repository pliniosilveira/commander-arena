// The Teenage Mutant Ninja Turtles deck, Squad (CR 702.157a): the real Oracle line of Roadkill Rodney ("Squad {3}" with its reminder text) goes through the grammar as a card with no
// override (SYNTHETIC name and no other ability: the card's Mutagen ability belongs to another group), is defined in an engine scenario and is played through applyAction, so the
// nodes the parser writes for the real text are what the engine runs. The engine's own rules are pinned in packages/engine/test/scenario-xx-squad.test.ts.
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const NAME = 'SYNTHETIC Squad Robot';
const LINE = JSON.stringify({
  oracleId: null,
  name: NAME,
  layout: 'normal',
  colorIdentity: [],
  faces: [
    {
      name: NAME,
      manaCost: '{2}',
      typeLine: 'Artifact Creature — Robot',
      oracleText:
        'Squad {3} (As an additional cost to cast this spell, you may pay {3} any number of times. When this creature enters, create that many tokens that are copies of it.)\nDeathtouch',
      power: '2',
      toughness: '2',
      loyalty: null,
      defense: null,
      colors: [],
    },
  ],
  source: 'SYNTHETIC',
  acceptance: true,
});

function robot(): CardDefinition {
  const [card] = parseGolden(LINE);
  if (card === undefined) throw new Error('the SYNTHETIC card did not parse');
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed).toEqual([]);
  expect(imported.support.reasons).toEqual([]);
  expect(imported.support.status).toBe('supported');
  return imported.definition;
}

const LIB = Array.from({ length: 8 }, () => 'Mountain');

describe('a card with "Squad {3}" (real line)', () => {
  const def = robot();

  test('is valid and carries the squad keyword with its cost', () => {
    expect(validateCard(def)).toEqual([]);
    expect(def.faces[0]?.abilities).toMatchObject([
      { kind: 'keyword', keyword: { kind: 'squad', cost: [{ kind: 'mana', symbols: ['3'] }] } },
      { kind: 'keyword', keyword: { kind: 'deathtouch' } },
    ]);
  });

  const casting = (lands: number) =>
    scenario()
      .define(def)
      .seat(0)
      .library(...LIB)
      .hand(def.name)
      .battlefield('Mountain', { count: lands })
      .seat(1)
      .library(...LIB)
      .at('precombatMain', { active: 0 })
      .build();

  test('paying the squad cost twice makes two token copies', () => {
    const g = casting(8);
    g.act(0).cast(def.name, { squads: 2 });
    g.act(0).payAuto();
    // {2} and two payments of {3}: all eight lands.
    expect(g.find({ name: 'Mountain', zone: 'battlefield' }).filter((o) => o.tapped)).toHaveLength(
      8,
    );
    for (let i = 0; i < 6 && g.state.stack.length > 0; i += 1) g.pass();
    const copies = g.find({ name: def.name, zone: 'battlefield' });
    expect(copies).toHaveLength(3);
    expect(copies.filter((o) => o.token !== null)).toHaveLength(2);
    g.expect.invariants();
  });

  test('paying it no times makes no token', () => {
    const g = casting(8);
    g.act(0).cast(def.name, { squads: 0 });
    g.act(0).payAuto();
    for (let i = 0; i < 6 && g.state.stack.length > 0; i += 1) g.pass();
    expect(g.find({ name: def.name, zone: 'battlefield' })).toHaveLength(1);
  });
});

/** A SYNTHETIC legendary creature with the given real keyword lines, imported through the grammar only. */
function legend(name: string, oracleText: string): CardDefinition {
  const line = JSON.stringify({
    oracleId: null,
    name,
    layout: 'normal',
    colorIdentity: [],
    faces: [
      {
        name,
        manaCost: '{2}',
        typeLine: 'Legendary Creature — Mutant',
        oracleText,
        power: '2',
        toughness: '2',
        loyalty: null,
        defense: null,
        colors: [],
      },
    ],
    source: 'SYNTHETIC',
    acceptance: true,
  });
  const [card] = parseGolden(line);
  if (card === undefined) throw new Error('the SYNTHETIC card did not parse');
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed).toEqual([]);
  expect(imported.support.status).toBe('supported');
  return imported.definition;
}

describe('the partner lines of the deck (real lines, SYNTHETIC cards)', () => {
  test('"Partner—Character select" is supported and valid', () => {
    const def = legend(
      'SYNTHETIC Turtle',
      'Menace\nPartner—Character select (You can have two commanders if both have this ability.)',
    );
    expect(validateCard(def)).toEqual([]);
    expect(def.faces[0]?.abilities).toMatchObject([
      { kind: 'keyword', keyword: { kind: 'menace' } },
      { kind: 'keyword', keyword: { kind: 'partnerCharacterSelect' } },
    ]);
  });

  test('"Partner with Bebop, Skull & Crossbones" is supported and valid', () => {
    const def = legend(
      'SYNTHETIC Rhino',
      'Partner with Bebop, Skull & Crossbones (When this creature enters, target player may put Bebop into their hand from their library, then shuffle.)\nTrample',
    );
    expect(validateCard(def)).toEqual([]);
    expect(def.faces[0]?.abilities).toMatchObject([
      { kind: 'keyword', keyword: { kind: 'partnerWith', name: 'Bebop, Skull & Crossbones' } },
      { kind: 'keyword', keyword: { kind: 'trample' } },
    ]);
  });
});
