// "return each creature your opponents control with toughness X or less to its owner's hand, where X is the number of Islands you control" (Scourge of Fleets), the REAL card of the
// golden corpus read through the grammar only and played through applyAction (CR 208.1, 107.3c, 608.2c, 611.2c, 101.4 for the opponents). Stand-ins are SYNTHETIC (named so).
import { readFileSync } from 'node:fs';
import { type CardDefinition, getView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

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

const SCOURGE = real('Scourge of Fleets');
const creature = (name: string, toughness: number) =>
  parsed(`SYNTHETIC ${name}`, 'Creature — Bear', '', {
    manaCost: '{1}',
    power: '1',
    toughness: String(toughness),
  });
const T1 = creature('Small', 1);
const T2 = creature('Medium', 2);
const T3 = creature('Large', 3);
const OWN = creature('Own Small', 1);
const FILLER = Array.from({ length: 30 }, () => 'Island');

describe('"with toughness X or less, where X is ..." of a group', () => {
  test('lowered as a toughness limit of the group, read when it resolves', () => {
    const text =
      "When ~ enters, return each creature your opponents control with toughness X or less to its owner's hand, where X is the number of Islands you control.";
    const face = readAll(text, 'creature');
    const json = JSON.stringify(face.abilities);
    expect(json).toContain('"toughnessAtMost"');
    expect(json).toContain('"controller":"opponent"');
  });

  test('without a definition of X, or with another limit word, it is not read', () => {
    expect(
      dropped(
        "When ~ enters, return each creature your opponents control with toughness X or less to its owner's hand.",
        'creature',
      ),
    ).toBeDefined();
    expect(
      dropped(
        "When ~ enters, return each creature your opponents control with toughness X or more to its owner's hand, where X is the number of Islands you control.",
        'creature',
      ),
    ).toBeDefined();
  });

  const game = (islands: number) => {
    const ids = [T1, T2, T3];
    let s = scenario({ seats: 3 })
      .define(SCOURGE)
      .define(OWN)
      .define(T1)
      .define(T2)
      .define(T3)
      .seat(0)
      .hand(SCOURGE.name)
      .battlefield(OWN.name)
      .battlefield('Island', { count: islands })
      .battlefield('Swamp', { count: 7 - islands })
      .library(...FILLER);
    for (const seat of [1, 2]) {
      s = s.seat(seat);
      for (const c of ids) s = s.battlefield(c.name);
      s = s.library(...FILLER);
    }
    return s.at('precombatMain', { active: 0, turn: 1 }).build();
  };
  const names = (g: ReturnType<typeof game>, seat: 0 | 1 | 2) =>
    getView(g.state, seat).battlefield.map((o) => o.name);

  test('two Islands: toughness 1 and 2 of every opponent return to hand, toughness 3 and your own stay', () => {
    const g = game(2);
    g.act(0).cast(SCOURGE.name, { pay: true });
    g.passAll();
    g.passAll();
    for (const seat of [1, 2] as const) {
      const here = names(g, seat);
      expect(here, `seat ${seat}`).not.toContain(T1.name);
      expect(here, `seat ${seat}`).not.toContain(T2.name);
      expect(here, `seat ${seat}`).toContain(T3.name);
      expect(g.state.seats[seat]?.hand.length, `seat ${seat}`).toBe(2);
    }
    expect(names(g, 0)).toContain(OWN.name);
    g.expect.invariants();
  });

  test('three Islands: X is 3, so toughness 3 returns too; X counts Islands you control, not lands', () => {
    const g = game(3);
    g.act(0).cast(SCOURGE.name, { pay: true });
    g.passAll();
    g.passAll();
    for (const seat of [1, 2] as const) {
      expect(names(g, seat), `seat ${seat}`).not.toContain(T3.name);
      expect(g.state.seats[seat]?.hand.length, `seat ${seat}`).toBe(3);
    }
    g.expect.invariants();
  });
});
