// Skyway Robber (Obscura Operation deck, issue 174): the REAL Oracle text (the corpus's golden.jsonl) goes through the grammar as a card with no override and is played through
// applyAction. Pins: CR 702.138a (the escape cost exiles five other cards from the graveyard), CR 702.138c and 607.2a (the permanent that escaped has the triggered ability, and the cards
// exiled with it are those its escape cost exiled), CR 608.2g and 118.9 (an artifact, instant or sorcery of them is cast without paying its mana cost), CR 603.4 (a Robber that was cast
// from the hand did not escape and has no such ability).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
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

const robber = real('Skyway Robber');
const LIBRARY = Array.from({ length: 12 }, () => 'Mountain');
const EXILED = ['Divination', 'Sol Ring', 'Grizzly Bears', 'Giant Spider', 'Typhoid Rats'];

describe('Skyway Robber', () => {
  test('is valid', () => {
    expect(validateCard(robber)).toEqual([]);
  });

  /** The Robber escapes from the graveyard (the five other cards are exiled by its cost), then attacks seat 1 of three. */
  const escaped = () => {
    const g = scenario({ seats: 3 })
      .define(robber)
      .seat(0)
      .library(...LIBRARY)
      .graveyard(robber.name, ...EXILED)
      .battlefield('Island', { count: 4 })
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(robber.name, { alternative: 'escape', pay: true });
    g.passAll();
    g.expect.zone(robber.name, 'battlefield', { seat: 0 });
    for (const name of EXILED) g.expect.zone(name, 'exile', { seat: 0 });
    return g;
  };

  const connect = (g: ReturnType<typeof escaped>) => {
    // The Robber has summoning sickness: it attacks the next turn of seat 0.
    g.advanceTo('declareAttackers', { attack: false, turn: 6 });
    g.act(0).declareAttackers([{ attacker: robber.name, target: { player: 1 } }]);
    g.advanceTo('combatDamage');
    g.passAll();
  };

  test('after it escaped, combat damage lets its controller cast an artifact, instant or sorcery exiled with it for free; a creature is not offered', () => {
    const g = escaped();
    connect(g);
    g.expect.pending('chooseCards', 0);
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error('unreachable');
    // Only the artifact, the instant or the sorcery: not the three creatures.
    expect(d.legal).toHaveLength(2);
    g.act(0).chooseCards('Sol Ring');
    g.expect.stack(['Sol Ring']);
    g.passAll();
    g.expect.zone('Sol Ring', 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('the controller may choose none, and the cards stay exiled', () => {
    const g = escaped();
    connect(g);
    g.act(0).chooseCards();
    for (const name of EXILED) g.expect.zone(name, 'exile', { seat: 0 });
    g.expect.stack([]);
  });

  test('a Robber that did not escape has no such ability', () => {
    const g = scenario({ seats: 3 })
      .define(robber)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(robber.name)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: robber.name, target: { player: 1 } }]);
    g.advanceTo('combatDamage');
    g.passAll();
    g.expect.stack([]);
    expect(g.state.pending?.kind).not.toBe('confirmOptional');
  });
});
