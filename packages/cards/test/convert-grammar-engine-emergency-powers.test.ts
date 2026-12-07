// Emergency Powers: "Each player shuffles their hand and graveyard into their library, then draws seven cards. Exile Emergency Powers.
// Addendum — If you cast this spell during your main phase, you may put a permanent card with mana value 7 or less from your hand onto the battlefield.", read from its real Oracle
// text in the golden corpus and played in a three-seat game (CR 202.3 mana value, CR 608.2d the choice as it resolves, CR 400.7, 110.2a). The put limit is a fixed number.
import { readFileSync } from 'node:fs';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const cards = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const card = cards.find((candidate) => candidate.name === 'Emergency Powers');
if (card === undefined) throw new Error('Emergency Powers is not in the golden corpus');
const powers = importCard(fromGoldenCard(card as GoldenCard), undefined, NO_OVERRIDES);
const BIG = parsed('SYNTHETIC Parsed Big Drop', 'Creature — Eldrazi', 'Trample', {
  manaCost: '{8}',
  power: '8',
  toughness: '8',
});

describe('Emergency Powers is read completely', () => {
  test('supported, nothing unparsed', () => {
    expect(powers.support.status).toBe('supported');
    expect(powers.support.unparsed).toEqual([]);
    expect(powers.support.reasons).toEqual([]);
  });

  test('the addendum is a conditional optional choice of a permanent card of mana value 7 or less', () => {
    const effect = powers.definition.faces[0]?.spell?.effect;
    expect(JSON.stringify(effect)).toContain('"manaValueAtMost":7');
    expect(JSON.stringify(effect)).toContain('castInOwnMainPhase');
  });
});

describe('Emergency Powers in a three-seat game', () => {
  // Each player has exactly seven cards in hand, graveyard and library together, so the seven drawn are known.
  const board = (step: 'precombatMain' | 'beginningOfCombat') =>
    scenario({ seats: 3 })
      .define(powers.definition)
      .define(BIG)
      .seat(0)
      .hand('Emergency Powers', 'Serra Angel', 'Lightning Bolt')
      .graveyard('Giant Spider')
      .library('Grizzly Bears', 'Grizzly Bears', 'Grizzly Bears', BIG.name)
      .pool('WUUUUUU')
      .seat(1)
      .hand('Island')
      .library(...Array.from({ length: 6 }, () => 'Forest'))
      .seat(2)
      .hand('Island')
      .graveyard('Swamp')
      .library(...Array.from({ length: 5 }, () => 'Forest'))
      .at(step, { active: 0, turn: 1 })
      .build();

  test('in your main phase: every player draws seven from the shuffled hand and graveyard, then you may put a permanent card of mana value 7 or less', () => {
    const g = board('precombatMain');
    g.act(0).cast('Emergency Powers', { pay: true });
    g.passAll();
    g.expect.zone('Emergency Powers', 'exile');
    g.expect.handSize(1, 7);
    g.expect.handSize(2, 7);
    g.expect.librarySize(2, 0);
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error(`expected chooseCards, got ${d?.kind}`);
    // The seven cards of the hand: three Bears, Angel, Spider, Bolt and the mana value 8 creature; the last two are not offered.
    expect(d.legal).toHaveLength(5);
    g.act(0).chooseCards('Serra Angel');
    g.expect.zone('Serra Angel', 'battlefield');
    g.expect.handSize(0, 6);
    g.expect.invariants();
  });

  test('the optional put may be declined', () => {
    const g = board('precombatMain');
    g.act(0).cast('Emergency Powers', { pay: true });
    g.passAll();
    g.act(0).chooseCards();
    g.expect.handSize(0, 7);
    g.expect.invariants();
  });

  test('cast outside a main phase there is no addendum', () => {
    const g = board('beginningOfCombat');
    g.act(0).cast('Emergency Powers', { pay: true });
    g.passAll();
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.handSize(0, 7);
    g.expect.handSize(1, 7);
    g.expect.handSize(2, 7);
    g.expect.zone('Emergency Powers', 'exile');
    g.expect.invariants();
  });
});
