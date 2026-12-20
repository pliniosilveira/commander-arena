// "If you would put one or more counters on a permanent or player, put twice that many of each of those kinds of counters on that permanent or player instead." (Innkeeper's Talent,
// level 3). The REAL Oracle text (the golden corpus's golden.jsonl) goes through the grammar as a card with no override and is played through applyAction; the spells and the infect
// creature beside it are SYNTHETIC cards read by the grammar. Pins: CR 614.1a (a replacement effect), CR 122.6a (who puts the counters: the controller of the spell or ability, or of the
// entering permanent), CR 120.3b (infect damage: the source's controller gives the poison counters), and the rulings: only counters its controller puts are doubled, on any permanent
// or player.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { validateCard } from '@commander-arena/engine';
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
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const TALENT = real("Innkeeper's Talent");
// SYNTHETIC helper cards.
const GROW = parsed('Synthetic Growth', 'Instant', 'Put two +1/+1 counters on target creature.', {
  manaCost: '{G}',
});
const VENOM = parsed('Synthetic Venom', 'Instant', 'Target player gets two poison counters.', {
  manaCost: '{B}',
});
const SPARK = parsed('Synthetic Spark', 'Instant', 'You get {E}{E}.', { manaCost: '{R}' });
const BLIGHTER = parsed('Synthetic Blighter', 'Creature — Phyrexian', 'Infect', {
  manaCost: '{1}{B}',
  power: '2',
  toughness: '2',
});

/** Seat 0 has the Talent at `level` and Grizzly Bears; seat 1 has Grizzly Bears and the spells in hand. */
function board(level: number) {
  return scenario({ seats: 2 })
    .define(TALENT)
    .define(GROW)
    .define(VENOM)
    .define(SPARK)
    .define(BLIGHTER)
    .seat(0)
    .hand(GROW.name, GROW.name, VENOM.name, SPARK.name)
    .library('Forest', 'Forest', 'Forest')
    .battlefield(TALENT.name, { level })
    .battlefield('Grizzly Bears', { label: 'mine' })
    .battlefield(BLIGHTER.name, { label: 'blighter' })
    .battlefield('Forest', 'Swamp', 'Mountain', 'Forest', 'Swamp', 'Mountain')
    .seat(1)
    .hand(GROW.name)
    .library('Forest', 'Forest', 'Forest')
    .battlefield('Grizzly Bears', { label: 'theirs' })
    .battlefield('Forest', 'Forest')
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
}

const seatOf = (g: ReturnType<typeof board>, seat: number) => {
  const s = g.state.seats[seat];
  if (s === undefined) throw new Error(`no seat ${seat}`);
  return s;
};

describe("Innkeeper's Talent", () => {
  test('the card is valid', () => {
    expect(validateCard(TALENT)).toEqual([]);
  });

  test('level 3: counters you put on any creature are doubled, your own or an opponent', () => {
    const g = board(3);
    g.act(0).cast({ name: GROW.name, seat: 0, nth: 0 }, { targets: ['mine'], pay: true });
    g.passAll();
    g.expect.counters('mine', { '+1/+1': 4 });
    g.act(0).cast({ name: GROW.name, seat: 0, nth: 0 }, { targets: ['theirs'], pay: true });
    g.passAll();
    g.expect.counters('theirs', { '+1/+1': 4 });
  });

  test('below level 3 nothing is doubled', () => {
    const g = board(2);
    g.act(0).cast({ name: GROW.name, seat: 0, nth: 0 }, { targets: ['mine'], pay: true });
    g.passAll();
    g.expect.counters('mine', { '+1/+1': 2 });
  });

  test('counters an opponent puts, even on your creature, are not doubled', () => {
    const g = board(3);
    // Seat 1 answers a spell of seat 0 with its own: its counters on seat 0's Bears are its own putting.
    g.act(0).cast(SPARK.name, { pay: true });
    g.act(0).pass();
    g.act(1).cast({ name: GROW.name, seat: 1 }, { targets: ['mine'], pay: true });
    g.passAll();
    g.expect.counters('mine', { '+1/+1': 2 });
  });

  test('counters you put on a player are doubled: poison on an opponent and energy on yourself', () => {
    const g = board(3);
    g.act(0).cast(VENOM.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    expect(seatOf(g, 1).poison).toBe(4);
    g.act(0).cast(SPARK.name, { pay: true });
    g.passAll();
    expect(seatOf(g, 0).energy).toBe(4);
  });

  test('its own combat trigger, and infect damage: the poison its source controller gives is doubled (CR 120.3b)', () => {
    const g = board(3);
    g.advanceTo('beginningOfCombat');
    // Its level 1 trigger: "put a +1/+1 counter on target creature you control", doubled.
    g.act(0).chooseTargets('blighter');
    g.passAll();
    g.expect.counters('blighter', { '+1/+1': 2 });
    g.advanceTo('declareAttackers');
    g.act(0).attack([{ name: BLIGHTER.name, seat: 0 }], { player: 1 });
    g.passAll();
    g.act(1).declareBlockers([]);
    g.passAll();
    expect(seatOf(g, 1).poison).toBe(8);
  });
});
