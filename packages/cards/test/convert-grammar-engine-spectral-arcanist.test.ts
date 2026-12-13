// Spectral Arcanist (deck support issue 178; CR 608.2g, 118.9, 202.3, 404.1, 614.1a): the REAL Oracle text of the golden corpus goes through the grammar with no override and is played in an
// engine scenario with 3 and 4 seats. The other cards are SYNTHETIC.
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

const ARCANIST = real('Spectral Arcanist');
const GAIN = parsed('SYNTHETIC Parsed Gain Three', 'Sorcery', 'You gain 3 life.', {
  manaCost: '{1}',
  colors: ['W'],
});
const DEAR = parsed('SYNTHETIC Parsed Dear Gain', 'Sorcery', 'You gain 3 life.', {
  manaCost: '{5}',
  colors: ['W'],
});
const THEIRS = parsed('SYNTHETIC Parsed Their Gain', 'Sorcery', 'You gain 3 life.', {
  manaCost: '{1}',
  colors: ['W'],
});
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

function table(seats: 3 | 4) {
  let b = scenario({ seats }).define(ARCANIST).define(GAIN).define(DEAR).define(THEIRS);
  for (let seat = 0; seat < seats; seat += 1) {
    b = b.seat(seat).library(...LIBRARY);
    if (seat === 0) {
      b = b.hand(ARCANIST.name).battlefield('Island', { count: 4 }).graveyard(GAIN.name, DEAR.name);
    }
    if (seat === 1) b = b.graveyard(THEIRS.name);
  }
  return b.at('precombatMain', { active: 0 }).build();
}

describe('Spectral Arcanist', () => {
  test('is valid', () => expect(validateCard(ARCANIST)).toEqual([]));

  test('casts a spell of another graveyard free and exiles it afterwards (3 seats)', () => {
    const g = table(3);
    g.act(0).cast(ARCANIST.name, { pay: true });
    g.passAll();
    g.act(0).accept();
    g.act(0).chooseCards({ name: THEIRS.name, zone: 'graveyard', seat: 1 });
    g.passAll();
    g.expect.life(0, 43);
    g.expect.zone(THEIRS.name, 'exile', { seat: 1 });
    g.expect.zone(DEAR.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('a spell above the number of Spirits is not offered', () => {
    const g = table(3);
    g.act(0).cast(ARCANIST.name, { pay: true });
    g.passAll();
    g.act(0).accept();
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error('no choice pending');
    const dear = g.find({ name: DEAR.name, zone: 'graveyard', seat: 0 }).map((o) => o.id);
    expect(d.legal.filter((id) => dear.includes(id as never))).toEqual([]);
    expect(d.legal).toHaveLength(2);
  });

  test('a spell of your own graveyard within the limit works too (4 seats)', () => {
    const g = table(4);
    g.act(0).cast(ARCANIST.name, { pay: true });
    g.passAll();
    g.act(0).accept();
    g.act(0).chooseCards({ name: GAIN.name, zone: 'graveyard', seat: 0 });
    g.passAll();
    g.expect.life(0, 43);
    g.expect.zone(GAIN.name, 'exile', { seat: 0 });
  });
});
