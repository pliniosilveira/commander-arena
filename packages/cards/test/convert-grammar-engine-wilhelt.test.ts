// Wilhelt, the Rotcleaver (Undead Unleashed deck), run as written: "Whenever another Zombie you control dies, if it didn't have decayed, create a 2/2 black Zombie creature token with
// decayed." (CR 603.4 intervening "if", 603.10a a "dies" trigger looks back, 113.7a last-known information, 702.147a decayed). The REAL card is read through the grammar with no override;
// the other creatures are SYNTHETIC (their names start with "SYNTHETIC").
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

const WILHELT = real('Wilhelt, the Rotcleaver');
const BOLT = 'Lightning Bolt';
const LIBRARY = Array.from({ length: 8 }, () => 'Swamp');

const ZOMBIE = 'SYNTHETIC Plain Zombie';
const DECAYED_ZOMBIE = 'SYNTHETIC Decayed Zombie';
const GRANTED_ZOMBIE = 'SYNTHETIC Flying Zombie';
const ELF = 'SYNTHETIC Elf Scout';
const zombie = parsed(ZOMBIE, 'Creature — Zombie', '', {
  manaCost: '{B}',
  power: '1',
  toughness: '1',
});
const decayedZombie = parsed(DECAYED_ZOMBIE, 'Creature — Zombie', 'Decayed', {
  manaCost: '{B}',
  power: '2',
  toughness: '2',
});
const flyingZombie = parsed(GRANTED_ZOMBIE, 'Creature — Zombie', 'Flying', {
  manaCost: '{B}',
  power: '1',
  toughness: '1',
});
const elf = parsed(ELF, 'Creature — Elf', '', { manaCost: '{G}', power: '1', toughness: '1' });

describe('Wilhelt, the Rotcleaver: the card', () => {
  test('is valid', () => {
    expect(validateCard(WILHELT)).toEqual([]);
  });
});

describe('Wilhelt, the Rotcleaver: "if it didn\'t have decayed" (CR 603.4, 603.10a, 113.7a)', () => {
  const board = (seats = 2) => {
    const b = scenario({ seats })
      .define(WILHELT)
      .define(zombie)
      .define(decayedZombie)
      .define(flyingZombie)
      .define(elf)
      .seat(0)
      .library(...LIBRARY)
      .hand(BOLT, BOLT, BOLT, BOLT)
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain')
      .battlefield(WILHELT.name, { label: 'wilhelt' })
      .battlefield(ZOMBIE, { label: 'plain' })
      .battlefield(DECAYED_ZOMBIE, { label: 'decayed' })
      .battlefield(GRANTED_ZOMBIE, { label: 'flying' })
      .battlefield(ELF, { label: 'elf' })
      .seat(1)
      .library(...LIBRARY)
      .battlefield(ZOMBIE, { label: 'theirs' });
    return (seats > 2 ? b.seat(2).library(...LIBRARY) : b)
      .at('precombatMain', { active: 0 })
      .build();
  };

  test('a Zombie of yours without decayed dies: a 2/2 black Zombie token with decayed', () => {
    const g = board();
    g.act(0).cast(`${BOLT}[0]`, { targets: ['plain'], pay: true });
    g.passAll();
    g.expect.zone('Zombie', 'battlefield', { seat: 0, count: 1 });
    g.expect.pt('Zombie', 2, 2);
    g.expect.derived('Zombie', { keywords: ['decayed'] });
    g.expect.invariants();
  });

  test('a Zombie of yours with decayed dies: no token (it had decayed as it last was)', () => {
    const g = board();
    g.act(0).cast(`${BOLT}[0]`, { targets: ['decayed'], pay: true });
    g.passAll();
    g.expect.zone(DECAYED_ZOMBIE, 'graveyard', { seat: 0, count: 1 });
    g.expect.zone('Zombie', 'battlefield', { seat: 0, count: 0 });
  });

  test('another keyword does not matter: a Zombie with flying and no decayed still makes a token', () => {
    const g = board();
    g.act(0).cast(`${BOLT}[0]`, { targets: ['flying'], pay: true });
    g.passAll();
    g.expect.zone('Zombie', 'battlefield', { seat: 0, count: 1 });
  });

  test('a token that has decayed dies: no new token, so the chain stops', () => {
    const g = board();
    g.act(0).cast(`${BOLT}[0]`, { targets: ['plain'], pay: true });
    g.passAll();
    g.act(0).cast(`${BOLT}[0]`, { targets: ['Zombie'], pay: true });
    g.passAll();
    g.expect.zone('Zombie', 'battlefield', { seat: 0, count: 0 });
  });

  test('a creature that is not a Zombie, and a Zombie of an opponent, make nothing', () => {
    const g = board(3);
    g.act(0).cast(`${BOLT}[0]`, { targets: ['elf'], pay: true });
    g.passAll();
    g.act(0).cast(`${BOLT}[0]`, { targets: ['theirs'], pay: true });
    g.passAll();
    g.expect.zone('Zombie', 'battlefield', { seat: 0, count: 0 });
    g.expect.zone('Zombie', 'battlefield', { seat: 1, count: 0 });
    g.expect.zone('Zombie', 'battlefield', { seat: 2, count: 0 });
  });

  test('Wilhelt itself dying makes nothing ("another")', () => {
    const g = board();
    g.act(0).cast(`${BOLT}[0]`, { targets: ['wilhelt'], pay: true });
    g.passAll();
    g.expect.zone('Zombie', 'battlefield', { seat: 0, count: 0 });
  });
});
