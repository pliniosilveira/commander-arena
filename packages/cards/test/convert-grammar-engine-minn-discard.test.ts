// Read the Runes and Thirst for Discovery (the Minn deck): the REAL cards of the golden corpus, read through the grammar only and played through applyAction.
// Read the Runes, "Draw X cards. For each card drawn this way, discard a card unless you sacrifice a permanent." (CR 701.9 Discard, 701.21a Sacrifice, 608.2c, 608.2d), as its rulings
// say: the player is never forced to sacrifice; they draw, then sacrifice any permanents they want (up to the number drawn), then discard that number less the permanents sacrificed,
// a smaller hand being discarded whole. Thirst for Discovery, "Draw three cards. Then discard two cards unless you discard a basic land card." (CR 701.9, 205.4a): two cards, or one
// basic land card alone. Stand-ins are the engine's real fixtures.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = cards.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.status, name).toBe('supported');
  expect(imported.support.unparsed, name).toEqual([]);
  return imported.definition;
}

const RUNES = real('Read the Runes');
const THIRST = real('Thirst for Discovery');
const BEARS = 'Grizzly Bears';
const ELVES = 'Llanowar Elves';
const BOLT = 'Lightning Bolt';
const RING = 'Sol Ring';
const TOWER = 'Command Tower';
const ANGEL = 'Serra Angel';
const RATS = 'Typhoid Rats';
const SPIDER = 'Giant Spider';

describe('Read the Runes', () => {
  test('reads as draw X, sacrifice up to that many permanents, discard the rest', () => {
    expect(validateCard(RUNES)).toEqual([]);
    expect(RUNES.faces[0]?.spell?.effect).toEqual({
      kind: 'sequence',
      effects: [
        { kind: 'draw', player: { kind: 'you' }, count: { kind: 'x' } },
        {
          kind: 'sacrifice',
          objects: {
            kind: 'choose',
            filter: {},
            count: { kind: 'thisWay', what: 'cardsDrawn' },
            upTo: true,
          },
        },
        {
          kind: 'discard',
          player: { kind: 'you' },
          count: {
            kind: 'subtract',
            of: [
              { kind: 'thisWay', what: 'cardsDrawn' },
              { kind: 'thisWay', what: 'sacrificed' },
            ],
          },
        },
      ],
    });
  });

  // X = 2 paid by three Islands; Sol Ring and Grizzly Bears are the other permanents; Lightning Bolt is already in hand.
  const build = () =>
    scenario({ seats: 3 })
      .define(RUNES)
      .seat(0)
      .library(ANGEL, RATS, SPIDER)
      .hand(RUNES.name, BOLT)
      .battlefield('Island', { count: 3 })
      .battlefield(RING, BEARS)
      .seat(1)
      .library(ELVES)
      .seat(2)
      .library(ELVES)
      .at('precombatMain')
      .build();

  const resolve = () => {
    const g = build();
    g.act(0).cast(RUNES.name, { pay: true, x: 2 });
    g.passAll();
    g.expect.handSize(0, 3);
    const d = g.state.pending;
    if (d?.kind !== 'choosePermanent') throw new Error('expected the sacrifice choice');
    expect(d.seat).toBe(0);
    expect(d.min).toBe(0);
    expect(d.max).toBe(2);
    return g;
  };

  test('sacrificing nothing: two cards are discarded, the player’s choice', () => {
    const g = resolve();
    g.act(0).choosePermanents();
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error('expected the discard');
    expect(d.min).toBe(2);
    expect(d.max).toBe(2);
    g.act(0).chooseCards(BOLT, RATS);
    g.expect.handSize(0, 1);
    g.expect.zone(BOLT, 'graveyard', { seat: 0 });
    g.expect.zone(RATS, 'graveyard', { seat: 0 });
    g.expect.zone(RING, 'battlefield', { seat: 0 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('sacrificing one permanent: one card fewer is discarded', () => {
    const g = resolve();
    g.act(0).choosePermanents(BEARS);
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error('expected the discard');
    expect(d.min).toBe(1);
    expect(d.max).toBe(1);
    g.act(0).chooseCards(BOLT);
    g.expect.handSize(0, 2);
    g.expect.zone(RING, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('sacrificing as many permanents as cards drawn: nothing is discarded', () => {
    const g = resolve();
    g.act(0).choosePermanents(BEARS, RING);
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.handSize(0, 3);
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.zone(RING, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('more than two permanents can’t be sacrificed for two cards drawn', () => {
    const g = resolve();
    expect(() => g.act(0).choosePermanents(BEARS, RING, 'Island')).toThrow();
  });

  test('as many cards left to discard as the hand holds: the whole hand goes, with nothing to choose', () => {
    const g = scenario({ seats: 2 })
      .define(RUNES)
      .seat(0)
      .library(ANGEL, RATS, SPIDER)
      .hand(RUNES.name)
      .battlefield('Island', { count: 4 })
      .seat(1)
      .library(ELVES)
      .at('precombatMain')
      .build();
    g.act(0).cast(RUNES.name, { pay: true, x: 3 });
    g.passAll();
    // The library held three cards: all drawn; the Islands paid for the spell, and none is sacrificed.
    g.act(0).choosePermanents();
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.handSize(0, 0);
    g.expect.zone(ANGEL, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('X of 0 draws nothing and asks nothing', () => {
    const g = build();
    g.act(0).cast(RUNES.name, { pay: true, x: 0 });
    g.passAll();
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.handSize(0, 1);
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });
});

describe('Thirst for Discovery', () => {
  test('reads as draw three, then discard two unless one basic land card', () => {
    expect(validateCard(THIRST)).toEqual([]);
    expect(THIRST.faces[0]?.spell?.effect).toEqual({
      kind: 'sequence',
      effects: [
        { kind: 'draw', player: { kind: 'you' }, count: 3 },
        {
          kind: 'discard',
          player: { kind: 'you' },
          count: 2,
          unless: { types: ['land'], supertypes: ['basic'] },
        },
      ],
    });
  });

  const build = (library: readonly string[]) =>
    scenario({ seats: 3 })
      .define(THIRST)
      .seat(0)
      .library(...library)
      .hand(THIRST.name)
      .battlefield('Island', { count: 3 })
      .seat(1)
      .library(ELVES)
      .seat(2)
      .library(ELVES)
      .at('precombatMain')
      .build();

  test('one basic land card alone is enough', () => {
    const g = build(['Forest', BEARS, TOWER]);
    g.act(0).cast(THIRST.name, { pay: true });
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error('expected the discard');
    expect(d.min).toBe(1);
    expect(d.max).toBe(2);
    // A nonbasic land is no basic land card: it can't be discarded alone.
    expect(d.orSingle).toEqual([g.id('Forest')]);
    expect(() => g.act(0).chooseCards(TOWER)).toThrow();
    g.act(0).chooseCards('Forest');
    g.expect.handSize(0, 2);
    g.expect.zone('Forest', 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('or two cards of any kind', () => {
    const g = build(['Forest', BEARS, TOWER]);
    g.act(0).cast(THIRST.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards(BEARS, TOWER);
    g.expect.handSize(0, 1);
    g.expect.zone('Forest', 'hand', { seat: 0 });
    g.expect.invariants();
  });

  test('with no basic land card, two cards are discarded', () => {
    const g = build([BEARS, TOWER, BOLT]);
    g.act(0).cast(THIRST.name, { pay: true });
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error('expected the discard');
    expect(d.min).toBe(2);
    expect(d.orSingle).toBeUndefined();
    g.act(0).chooseCards(BEARS, BOLT);
    g.expect.handSize(0, 1);
    g.expect.invariants();
  });
});
