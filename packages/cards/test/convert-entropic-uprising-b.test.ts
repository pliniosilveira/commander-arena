// Chain of Vapor, Frenzied Fugue, Nath of the Gilt-Leaf and Yidris, Maelstrom Wielder (issue 223, Entropic Uprising). The REAL Oracle texts (the golden corpus's golden.jsonl) go
// through the grammar with no override and are played at a table of three seats. Pins: CR 701.21, 707.10, 707.10c, 608.2d, 303.4b, 613.1b, 701.9b, 702.85a, 702.85c.
// Basic lands and vanilla creatures are the scenario's own; Cheap is SYNTHETIC.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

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

const CHAIN = real('Chain of Vapor');
const FUGUE = real('Frenzied Fugue');
const NATH = real('Nath of the Gilt-Leaf');
const YIDRIS = real('Yidris, Maelstrom Wielder');
const CARDS = [CHAIN, FUGUE, NATH, YIDRIS];

const BEARS = 'Grizzly Bears';
const LIBRARY = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains'];

const base = () => {
  let s = scenario({ seats: 3 });
  for (const card of CARDS) s = s.define(card);
  for (const seat of [0, 1, 2] as const) s = s.seat(seat).library(...LIBRARY);
  return s;
};

test('the cards are valid', () => {
  for (const card of CARDS) expect(validateCard(card)).toEqual([]);
});

describe('Chain of Vapor', () => {
  const game = (lands: readonly string[] = ['Forest', 'Forest']) =>
    base()
      .seat(0)
      .hand(CHAIN.name)
      .battlefield('Island', BEARS)
      .seat(1)
      .battlefield(BEARS, ...lands)
      .seat(2)
      .battlefield(BEARS, 'Swamp')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  const cast = (g: ReturnType<typeof game>) => {
    g.act(0).cast(CHAIN.name, { targets: [`${BEARS}[1]`], pay: true });
    g.passAll();
  };

  test('the returned creature goes to its owner and its controller is asked', () => {
    const g = game();
    cast(g);
    g.expect.pending('confirmOptional', 1);
  });

  test('declining the sacrifice ends it: no copy', () => {
    const g = game();
    cast(g);
    g.act(1).decline();
    g.expect.stack([]);
    expect(g.object(CHAIN.name).zone).toBe('graveyard');
  });

  test('a sacrificed land offers the copy, whose controller picks its new target', () => {
    const g = game();
    cast(g);
    g.act(1).accept();
    g.act(1).choosePermanents('Forest[0]');
    g.expect.pending('confirmOptional', 1);
    g.act(1).accept();
    g.act(1).chooseTargets(g.id({ name: BEARS, zone: 'battlefield', seat: 0 }));
    g.expect.stack([CHAIN.name]);
    const copy = g.object({ name: CHAIN.name, zone: 'stack' });
    expect(copy.copyOf).toBeDefined();
    expect(copy.controller).toBe(1);
    g.passAll();
    // The copy returns seat 0's creature, and now seat 0 is asked (the chain goes on).
    g.expect.pending('confirmOptional', 0);
  });

  test('declining the copy after the sacrifice makes none', () => {
    const g = game();
    cast(g);
    g.act(1).accept();
    g.act(1).choosePermanents('Forest[0]');
    g.act(1).decline();
    g.expect.stack([]);
  });

  test('a stolen permanent: the player who controlled it is asked, not its owner', () => {
    const g = base()
      .seat(0)
      .hand(CHAIN.name)
      .battlefield('Island')
      .seat(1)
      .battlefield(BEARS, { controller: 2 })
      .seat(2)
      .battlefield('Swamp')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(CHAIN.name, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.pending('confirmOptional', 2);
  });

  test('a controller with no land is not asked', () => {
    const g = game([]);
    cast(g);
    g.expect.stack([]);
    expect(g.object(CHAIN.name).zone).toBe('graveyard');
  });
});

describe('Frenzied Fugue', () => {
  const game = () =>
    base()
      .seat(0)
      .hand(FUGUE.name)
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain')
      .seat(2)
      .battlefield(BEARS)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('entering takes the permanent, untaps it and gives haste until end of turn, and it goes back', () => {
    const g = game();
    g.act(0).cast(FUGUE.name, { targets: [BEARS], pay: true });
    g.passAll();
    g.passAll();
    expect(g.find({ name: BEARS, zone: 'battlefield', seat: 0 })).toHaveLength(1);
    g.advanceTo('upkeep');
    expect(g.find({ name: BEARS, zone: 'battlefield', seat: 2 })).toHaveLength(1);
  });

  test('at your next upkeep it is taken again', () => {
    const g = game();
    g.act(0).cast(FUGUE.name, { targets: [BEARS], pay: true });
    g.passAll();
    g.passAll();
    g.advanceTo('precombatMain', { turn: 6 });
    expect(g.find({ name: BEARS, zone: 'battlefield', seat: 0 })).toHaveLength(1);
  });
});

describe('Nath of the Gilt-Leaf', () => {
  test('at your upkeep the chosen opponent discards a card at random and you may make an Elf', () => {
    const g = base()
      .seat(0)
      .battlefield(NATH.name)
      .seat(2)
      .hand('Forest', 'Island')
      .at('end', { active: 2, turn: 3 })
      .build();
    g.advanceTo('upkeep');
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    g.act(0).accept();
    g.expect.handSize(2, 1);
    g.passAll();
    g.act(0).accept();
    expect(g.find({ name: 'Elf Warrior', zone: 'battlefield' })).toHaveLength(1);
  });
});

const sorcery = (name: string, manaCost: string[], twice = false): CardDefinition => ({
  oracleId: name,
  name,
  layout: 'normal',
  colorIdentity: ['U'],
  support: 'supported',
  faces: [
    {
      name,
      manaCost,
      supertypes: [],
      types: ['sorcery'],
      subtypes: [],
      colors: ['U'],
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      oracleText: 'SYNTHETIC',
      abilities: [],
      spell: {
        effect: twice
          ? {
              kind: 'sequence',
              effects: [1, 2].map(() => ({
                kind: 'nextSpellModifier',
                spells: { castFromHand: true },
                grants: 'cascade',
                every: true,
              })),
            }
          : { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
      },
    },
  ],
});

describe('Yidris, Maelstrom Wielder', () => {
  const BIG = 'SYNTHETIC Two Drop';
  const SMALL = 'SYNTHETIC One Drop';
  const DOUBLE = 'SYNTHETIC Twice Cascading';
  const game = (step: 'precombatMain' | 'beginningOfCombat' = 'beginningOfCombat') =>
    base()
      .define(sorcery(BIG, ['1', 'U']))
      .define(sorcery(SMALL, ['U']))
      .define(sorcery(DOUBLE, ['U'], true))
      .seat(0)
      .battlefield(YIDRIS.name, 'Island', 'Island', 'Island', 'Island', 'Island', 'Island')
      .hand(BIG, BIG, DOUBLE)
      .library(SMALL, SMALL, SMALL, 'Island')
      .at(step, { active: 0, turn: 3 })
      .build();

  const connect = (g: ReturnType<typeof game>) => {
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(YIDRIS.name, { player: 2 });
    g.advanceTo('postcombatMain');
  };

  test('before Yidris connects, a spell cast from the hand has no cascade', () => {
    const g = game('precombatMain');
    g.act(0).cast(`${BIG}[0]`, { pay: true });
    g.expect.stack([BIG]);
  });

  test('every spell cast from the hand afterwards cascades, and the spell cast by cascade does not', () => {
    const g = game();
    connect(g);
    g.act(0).cast(`${BIG}[0]`, { pay: true });
    g.expect.stack([`${BIG} (ability)`, BIG]);
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).accept();
    // The card from the library is cast from exile: it has no cascade.
    g.expect.stack([SMALL, BIG]);
    g.passAll();
    g.act(0).cast(`${BIG}[0]`, { pay: true });
    g.expect.stack([`${BIG} (ability)`, BIG]);
  });

  test('two instances of the grant give two cascades', () => {
    const g = game('precombatMain');
    g.act(0).cast(DOUBLE, { pay: true });
    g.passAll();
    g.act(0).cast(`${BIG}[0]`, { pay: true });
    g.expect.stack([`${BIG} (ability)`, `${BIG} (ability)`, BIG]);
  });
});
