// Curse of Vitality, Mirri, Weatherlight Duelist and Grappling Hook (issue 216, group C). The REAL Oracle texts (the golden corpus's golden.jsonl) go through the grammar with no
// override and are played in a game. Pins: CR 508.6 (attacking a player), 508.1c (restrictions on attacking), 509.1b (restrictions on blocking), 509.1c (requirements to block).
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

const CURSE = real('Curse of Vitality');
const MIRRI = real('Mirri, Weatherlight Duelist');
const HOOK = real('Grappling Hook');
const BEARS = 'Grizzly Bears';

test('the three cards are valid', () => {
  for (const card of [CURSE, MIRRI, HOOK]) expect(validateCard(card)).toEqual([]);
});

describe('Curse of Vitality', () => {
  test('its controller gains 2, and so does each opponent attacking the enchanted player (three seats)', () => {
    const g = scenario({ seats: 3 })
      .define(CURSE)
      .seat(0)
      .battlefield(BEARS, { label: 'a0' })
      .library('Plains', 'Plains')
      .seat(1)
      .library('Plains', 'Plains')
      .seat(2)
      .hand(CURSE.name)
      .battlefield('Plains', { count: 3 })
      .library('Plains', 'Plains')
      .at('precombatMain', { active: 2 })
      .build();
    g.act(2).cast(CURSE.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.advanceTo('declareAttackers', { turn: 'next', attack: false });
    const before = g.state.seats.map((s) => s.life);
    g.act(0).declareAttackers([{ attacker: 'a0', target: { player: 1 } }]);
    g.passAll();
    expect(g.state.seats.map((s) => s.life)).toEqual([
      (before[0] ?? 0) + 2,
      before[1],
      (before[2] ?? 0) + 2,
    ]);
  });
});

describe('Mirri, Weatherlight Duelist', () => {
  test('attacking, each opponent blocks with one creature only; tapped, only one creature can attack her controller (three seats)', () => {
    const g = scenario({ seats: 3 })
      .define(MIRRI)
      .seat(0)
      .battlefield(MIRRI.name, { label: 'mirri' })
      .library('Plains', 'Plains')
      .seat(1)
      .battlefield(BEARS, { label: 'b1' })
      .battlefield(BEARS, { label: 'b2' })
      .library('Plains', 'Plains')
      .seat(2)
      .battlefield(BEARS, { label: 'c1' })
      .library('Plains', 'Plains')
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'mirri', target: { player: 1 } }]);
    g.passAll();
    g.advanceTo('declareBlockers');
    expect(
      g.act(1).try.declareBlockers([
        { blocker: 'b1', attacker: 'mirri' },
        { blocker: 'b2', attacker: 'mirri' },
      ]).ok,
    ).toBe(false);
    g.act(1).declareBlockers([]);
    g.advanceTo('declareAttackers', { turn: 'next', attack: false });
    // Seat 1's turn: Mirri is still tapped (it attacked and has not untapped).
    g.expect.tapped('mirri', true);
    expect(
      g.act(1).try.declareAttackers([
        { attacker: 'b1', target: { player: 0 } },
        { attacker: 'b2', target: { player: 0 } },
      ]).ok,
    ).toBe(false);
    expect(
      g.act(1).try.declareAttackers([
        { attacker: 'b1', target: { player: 0 } },
        { attacker: 'b2', target: { player: 2 } },
      ]).ok,
    ).toBe(true);
  });
});

describe('Grappling Hook', () => {
  test('the equipped attacker has double strike and the chosen creature must block it', () => {
    const g = scenario({ seats: 2 })
      .define(HOOK)
      .seat(0)
      .battlefield(BEARS, { label: 'hooked' })
      .battlefield(HOOK.name, { attachedTo: 'hooked' })
      .library('Plains', 'Plains')
      .seat(1)
      .battlefield(BEARS, { label: 'd0' })
      .library('Plains', 'Plains')
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'hooked', target: { player: 1 } }]);
    g.act(0).chooseTargets('d0');
    g.passAll();
    g.act(0).accept();
    g.advanceTo('declareBlockers');
    expect(g.act(1).try.declareBlockers([]).ok).toBe(false);
    g.act(1).declareBlockers([{ blocker: 'd0', attacker: 'hooked' }]);
  });
});
