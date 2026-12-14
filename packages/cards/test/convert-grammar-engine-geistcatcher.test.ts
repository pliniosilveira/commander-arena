// Prowling Geistcatcher (Undead Unleashed deck), run as written: "Whenever you sacrifice another creature, exile it. If that creature was a token, put a +1/+1 counter on this creature."
// and "When this creature leaves the battlefield, return each card exiled with it to the battlefield under your control." (CR 701.21a sacrifice, 603.10a a leaves trigger looks back,
// 113.7a last-known information, 111.1 and 111.7 tokens, 607.2a linked abilities, 110.2a under your control). The REAL card is read through the grammar with no override; the other
// cards are SYNTHETIC (their names start with "SYNTHETIC").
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

const GEIST = real('Prowling Geistcatcher');
const BOLT = 'Lightning Bolt';
const LIBRARY = Array.from({ length: 8 }, () => 'Swamp');

const ALTAR = 'SYNTHETIC Sacrifice Altar';
const BEAR = 'SYNTHETIC Card Bear';
const BEAR2 = 'SYNTHETIC Card Wolf';
const MAKER = 'SYNTHETIC Soldier Maker';
const altar = parsed(ALTAR, 'Artifact', 'Sacrifice a creature: You gain 1 life.', {
  manaCost: '{1}',
});
const bear = parsed(BEAR, 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  power: '2',
  toughness: '2',
});
const wolf = parsed(BEAR2, 'Creature — Wolf', '', {
  manaCost: '{1}{G}',
  power: '2',
  toughness: '2',
});
const DOOM = 'SYNTHETIC Doom Blade';
const doom = parsed(DOOM, 'Instant', 'Destroy target creature.', { manaCost: '{1}{B}' });
const THIEF = 'SYNTHETIC Mind Theft';
const thief = parsed(THIEF, 'Sorcery', 'Gain control of target creature.', { manaCost: '{2}{U}' });
const maker = parsed(MAKER, 'Sorcery', 'Create a 1/1 white Soldier creature token.', {
  manaCost: '{W}',
});

describe('Prowling Geistcatcher: the card', () => {
  test('is valid', () => {
    expect(validateCard(GEIST)).toEqual([]);
  });
});

describe('Prowling Geistcatcher: the sacrifice trigger and the return', () => {
  const board = (seats = 2) => {
    const b = scenario({ seats })
      .define(GEIST)
      .define(altar)
      .define(bear)
      .define(wolf)
      .define(maker)
      .define(doom)
      .define(thief)
      .seat(0)
      .library(...LIBRARY)
      .hand(MAKER, BOLT, DOOM, THIEF)
      .battlefield('Plains', 'Mountain', 'Swamp', 'Swamp', 'Island', 'Island', 'Island')
      .battlefield(GEIST.name, { label: 'geist' })
      .battlefield(ALTAR)
      .battlefield(BEAR, { label: 'bear' })
      .battlefield(BEAR2, { label: 'wolf' })
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEAR, { label: 'theirs' });
    return (seats > 2 ? b.seat(2).library(...LIBRARY) : b)
      .at('precombatMain', { active: 0 })
      .build();
  };

  test('a nontoken creature you sacrifice is exiled; no counter (it was not a token)', () => {
    const g = board();
    g.act(0).activate(ALTAR);
    g.act(0).choosePermanents('bear');
    g.passAll();
    g.expect.zone(BEAR, 'exile', { seat: 0, count: 1 });
    g.expect.zone(BEAR, 'graveyard', { seat: 0, count: 0 });
    g.expect.counters('geist', {});
    g.expect.invariants();
  });

  test('a token you sacrifice: the +1/+1 counter, from what the creature last was (CR 113.7a)', () => {
    const g = board();
    g.act(0).cast(MAKER, { pay: true });
    g.passAll();
    g.act(0).activate(ALTAR);
    g.act(0).choosePermanents('Soldier');
    g.passAll();
    g.expect.counters('geist', { '+1/+1': 1 });
    g.expect.pt(GEIST.name, 3, 5);
    g.expect.zone('Soldier', 'battlefield', { seat: 0, count: 0 });
    g.expect.invariants();
  });

  test('Prowling Geistcatcher itself sacrificed makes nothing ("another")', () => {
    const g = board();
    g.act(0).activate(ALTAR);
    g.act(0).choosePermanents('geist');
    g.passAll();
    g.expect.zone(GEIST.name, 'graveyard', { seat: 0, count: 1 });
    g.expect.zone(GEIST.name, 'exile', { seat: 0, count: 0 });
  });

  test('when it leaves the battlefield every card exiled with it returns under your control', () => {
    const g = board();
    g.act(0).activate(ALTAR);
    g.act(0).choosePermanents('bear');
    g.passAll();
    g.act(0).activate(ALTAR);
    g.act(0).choosePermanents('wolf');
    g.passAll();
    g.expect.zone(BEAR, 'exile', { seat: 0, count: 1 });
    g.expect.zone(BEAR2, 'exile', { seat: 0, count: 1 });
    g.act(0).cast(DOOM, { targets: ['geist'], pay: true });
    g.passAll();
    g.passAll();
    g.expect.zone(GEIST.name, 'graveyard', { seat: 0, count: 1 });
    g.expect.zone(BEAR, 'battlefield', { seat: 0, count: 1 });
    g.expect.zone(BEAR2, 'battlefield', { seat: 0, count: 1 });
    g.expect.zone(BEAR, 'exile', { seat: 0, count: 0 });
    g.expect.invariants();
  });

  test("a stolen creature sacrificed is exiled from its owner's graveyard and returns under YOUR control (CR 110.2a)", () => {
    const g = board(3);
    g.act(0).cast(THIEF, { targets: ['theirs'], pay: true });
    g.passAll();
    g.act(0).activate(ALTAR);
    g.act(0).choosePermanents('theirs');
    g.passAll();
    g.expect.zone(BEAR, 'exile', { seat: 1, count: 1 });
    g.act(0).cast(DOOM, { targets: ['geist'], pay: true });
    g.passAll();
    g.passAll();
    g.expect.zone(BEAR, 'battlefield', { seat: 0, count: 2 });
    g.expect.zone(BEAR, 'battlefield', { seat: 1, count: 0 });
    g.expect.invariants();
  });

  test('a creature of an opponent that dies is not exiled (only your sacrifices count)', () => {
    const g = board(3);
    g.act(0).cast(`${BOLT}[0]`, { targets: ['theirs'], pay: true });
    g.passAll();
    g.expect.zone(BEAR, 'exile', { count: 0 });
    g.expect.zone(BEAR, 'graveyard', { seat: 1, count: 1 });
    g.expect.counters('geist', {});
  });

  test('with nothing exiled, leaving the battlefield returns nothing and does not fail', () => {
    const g = board(3);
    g.act(0).cast(DOOM, { targets: ['geist'], pay: true });
    g.passAll();
    g.expect.zone(GEIST.name, 'graveyard', { seat: 0, count: 1 });
    g.expect.invariants();
  });
});
