// We Are The Borg deck (issue 80), Join the Collective: the REAL Oracle text (golden.jsonl) goes through the grammar as a card with no override, is defined in an engine scenario and is
// played through applyAction. Pins: CR 701.8 (Destroy), CR 701.19 (Regenerate), CR 608.2c, CR 107.3c, CR 111.10 (tokens).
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

const JOIN = real('Join the Collective');
const BEARS = 'Grizzly Bears';
const GOLEM = 'SYNTHETIC Braids Golem';
const INDESTRUCTIBLE = 'SYNTHETIC Indestructible 2/2';
const TROLL = 'SYNTHETIC Regenerating Troll';
const FILLER = Array.from({ length: 8 }, () => 'Island');

describe('Join the Collective: destroy all creatures, then a Borg token for each nonartifact creature destroyed (CR 701.8, 608.2c, 107.3c)', () => {
  test('is valid and reads what the destroy destroyed', () => {
    expect(validateCard(JOIN)).toEqual([]);
    expect(JSON.stringify(JOIN.faces[0])).toContain('destroyedNonartifactCreatures');
  });

  const start = (seats: number, mine: string[], theirs: string[]) => {
    const b = scenario({ seats })
      .define(JOIN)
      .seat(0)
      .library(...FILLER)
      .hand(JOIN.name)
      .battlefield('Plains', { count: 7 })
      .battlefield('Swamp', { count: 2 });
    if (mine.length > 0) b.battlefield(...mine);
    for (let seat = 1; seat < seats; seat += 1) {
      b.seat(seat).library(...FILLER);
      if (theirs.length > 0) b.battlefield(...theirs);
    }
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  for (const seats of [2, 3, 4]) {
    test(`X counts every nonartifact creature, whoever controlled it; artifact creatures are not counted (${seats} seats)`, () => {
      const g = start(seats, [BEARS, BEARS, GOLEM], [BEARS]);
      g.act(0).cast(JOIN.name, { pay: true });
      g.passAll();
      g.expect.zone(BEARS, 'battlefield', { count: 0 });
      g.expect.zone(GOLEM, 'battlefield', { count: 0 });
      const borg = g.find({ name: 'Borg', zone: 'battlefield', seat: 0 });
      expect(borg).toHaveLength(2 + (seats - 1));
      g.expect.pt('Borg[0]', 1, 1);
      g.expect.derived('Borg[0]', {
        types: ['artifact', 'creature'],
        subtypes: ['Borg'],
        colors: [],
      });
      g.expect.invariants();
    });
  }

  test('an indestructible creature is not destroyed, so it is not counted (CR 701.8b)', () => {
    const g = start(2, [BEARS, INDESTRUCTIBLE], [BEARS]);
    g.act(0).cast(JOIN.name, { pay: true });
    g.passAll();
    g.expect.zone(INDESTRUCTIBLE, 'battlefield', { seat: 0, count: 1 });
    expect(g.find({ name: 'Borg', zone: 'battlefield', seat: 0 })).toHaveLength(2);
  });

  test('a creature that regenerates is not destroyed, so it is not counted (CR 701.19a)', () => {
    const g = start(2, [BEARS, TROLL], [BEARS]);
    g.act(0).activate(TROLL, { pay: true });
    g.passAll();
    g.act(0).cast(JOIN.name, { pay: true });
    g.passAll();
    g.expect.zone(TROLL, 'battlefield', { seat: 0, count: 1 });
    expect(g.find({ name: 'Borg', zone: 'battlefield', seat: 0 })).toHaveLength(2);
  });

  test('with no nonartifact creature destroyed there is no token', () => {
    const g = start(2, [GOLEM], []);
    g.act(0).cast(JOIN.name, { pay: true });
    g.passAll();
    g.expect.zone('Borg', 'battlefield', { count: 0 });
  });
});
