// Riku of Many Paths: "Whenever you cast a modal spell, choose up to X, where X is the number of times you chose a mode for that spell —" and three modes. The REAL Oracle text (the golden
// corpus's golden.jsonl) goes through the grammar as a card with no override and is played through applyAction; the modal spells it is cast with are SYNTHETIC (their names say so).
// Pins: CR 700.2 (a spell is modal when it has two or more bulleted options and an instruction to choose a number of them; spree spells are modal, CR 700.2h), CR 700.2b (the modes of a
// triggered ability are chosen as it is put on the stack; "up to" lets none be chosen, and with none it is removed), CR 700.2d (each of Riku's own modes once), CR 601.2i (a cast
// trigger triggers as the spell becomes cast), and the rulings: X counts every time a mode was chosen for the spell (a mode chosen three times makes X three), and Riku's own modes
// are never chosen twice.
import { readFileSync } from 'node:fs';
import type { CardDefinition, ChooseModesDecision } from '@commander-arena/engine';
import { validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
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

const RIKU = real('Riku of Many Paths');

const sorcery = (name: string, text: string) =>
  parsed(name, 'Sorcery', text, { manaCost: '{R}', colors: ['R'] });

const CHOOSE_ONE = sorcery(
  'SYNTHETIC Riku Charm',
  'Choose one —\n• You gain 1 life.\n• You gain 2 life.\n• You gain 3 life.',
);
const CHOOSE_TWO = sorcery(
  'SYNTHETIC Riku Command',
  'Choose two —\n• You gain 1 life.\n• You gain 2 life.\n• You gain 3 life.',
);
const REPEATABLE = sorcery(
  'SYNTHETIC Riku Echoes',
  'Choose three. You may choose the same mode more than once.\n• You gain 1 life.\n• You gain 2 life.',
);
const SPREE = sorcery(
  'SYNTHETIC Riku Spree',
  'Spree\n+ {1} — You gain 1 life.\n+ {1} — You gain 2 life.',
);
const PLAIN = sorcery('SYNTHETIC Riku Plain', 'You gain 1 life.');
const SPELLS = [CHOOSE_ONE, CHOOSE_TWO, REPEATABLE, SPREE, PLAIN];

/** Riku on seat 0's battlefield, `hand` in the hand of `caster`, mana for both, an Island on top of seat 0's library. */
function board(hand: string, caster: 0 | 1 = 0, seats = 2) {
  let b = SPELLS.reduce((acc, card) => acc.define(card), scenario({ seats }).define(RIKU));
  b = b
    .seat(0)
    .library('Island', 'Plains', 'Plains')
    .battlefield(RIKU.name, { label: 'riku' })
    .battlefield('Mountain', { count: 4 });
  if (caster === 0) b = b.hand(hand);
  for (let seat = 1; seat < seats; seat += 1) {
    b = b.seat(seat).library('Plains', 'Plains', 'Plains').battlefield('Mountain', { count: 4 });
    if (seat === caster) b = b.hand(hand);
  }
  return b.at('precombatMain', { active: caster, turn: 3 }).build();
}

function modesOf(g: ScenarioGame): ChooseModesDecision {
  const d = g.state.pending;
  if (d?.kind !== 'chooseModes') throw new Error(`expected chooseModes, got ${d?.kind}`);
  return d;
}

function birds(g: ScenarioGame): number {
  return Object.values(g.state.objects).filter(
    (o) => o.zone === 'battlefield' && o.token?.characteristics.subtypes.includes('Bird') === true,
  ).length;
}

describe('Riku of Many Paths', () => {
  test('reads as a cast trigger of a modal spell whose most modes is the triggering spell’s', () => {
    expect(validateCard(RIKU)).toEqual([]);
    const ability = RIKU.faces[0]?.abilities[0];
    if (ability?.kind !== 'triggered') throw new Error('no triggered ability');
    expect(ability.trigger).toMatchObject({
      kind: 'castSpell',
      by: 'you',
      filter: { stackKind: 'spell', modal: true },
    });
    expect(ability.chooseModes).toEqual({ min: 0, max: 3, maxTriggerSpellModes: true });
    expect(ability.modes).toHaveLength(3);
  });

  test('the engine refuses the dynamic limit on a trigger that is not a cast, or with a minimum above 0', () => {
    const face = RIKU.faces[0];
    const ability = face?.abilities[0];
    if (face === undefined || ability?.kind !== 'triggered' || ability.chooseModes === undefined) {
      throw new Error('no modal triggered ability');
    }
    const withAbility = (a: typeof ability): CardDefinition => ({
      ...RIKU,
      faces: [{ ...face, abilities: [a] }],
    });
    expect(
      validateCard(withAbility({ ...ability, trigger: { kind: 'upkeep', whose: 'you' } })),
    ).not.toEqual([]);
    expect(
      validateCard(withAbility({ ...ability, chooseModes: { ...ability.chooseModes, min: 1 } })),
    ).not.toEqual([]);
  });

  test('a "choose one" spell: up to one of Riku’s modes; the Bird mode makes a 1/1 flier', () => {
    const g = board(CHOOSE_ONE.name);
    g.act(0).cast(CHOOSE_ONE.name, { modes: [0], pay: true });
    const d = modesOf(g);
    expect(d).toMatchObject({ purpose: 'trigger', min: 0, max: 1, sets: [[], [0], [1], [2]] });
    g.act(0).chooseModes(2);
    g.passAll();
    expect(birds(g)).toBe(1);
    g.expect.life(0, 41);
    g.expect.invariants();
  });

  test('the counter mode: a +1/+1 counter on Riku and trample until end of turn', () => {
    const g = board(CHOOSE_ONE.name);
    g.act(0).cast(CHOOSE_ONE.name, { modes: [1], pay: true });
    g.act(0).chooseModes(1);
    g.passAll();
    g.expect.counters('riku', { '+1/+1': 1 });
    g.expect.derived('riku', { keywords: ['trample'] });
    g.expect.invariants();
  });

  test('the exile mode: the top card is exiled and may be played (a land, in the main phase)', () => {
    const g = board(CHOOSE_ONE.name);
    g.act(0).cast(CHOOSE_ONE.name, { modes: [0], pay: true });
    g.act(0).chooseModes(0);
    g.passAll();
    g.expect.zone('Island', 'exile', { seat: 0 });
    g.act(0).playLand('Island');
    g.expect.zone('Island', 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('choosing no mode removes the ability from the stack (CR 700.2b)', () => {
    const g = board(CHOOSE_ONE.name);
    g.act(0).cast(CHOOSE_ONE.name, { modes: [0], pay: true });
    g.act(0).chooseModes();
    g.expect.stack([CHOOSE_ONE.name]);
    g.passAll();
    expect(birds(g)).toBe(0);
    g.expect.life(0, 41);
  });

  test('a "choose two" spell: up to two of Riku’s modes, never three', () => {
    const g = board(CHOOSE_TWO.name);
    g.act(0).cast(CHOOSE_TWO.name, { modes: [0, 2], pay: true });
    const d = modesOf(g);
    expect(d.max).toBe(2);
    expect(d.sets.some((s) => s.length === 3)).toBe(false);
    expect(d.sets).toContainEqual([1, 2]);
    g.act(0).chooseModes(1, 2);
    g.passAll();
    expect(birds(g)).toBe(1);
    g.expect.counters('riku', { '+1/+1': 1 });
    g.expect.life(0, 44);
    g.expect.invariants();
  });

  test('a mode chosen three times counts three: all of Riku’s modes, each once', () => {
    const g = board(REPEATABLE.name);
    g.act(0).cast(REPEATABLE.name, { modes: [0, 0, 0], pay: true });
    const d = modesOf(g);
    expect(d.max).toBe(3);
    expect(d.repeatable).toBeUndefined();
    expect(d.sets).toContainEqual([0, 1, 2]);
    expect(d.sets.some((s) => new Set(s).size !== s.length)).toBe(false);
    g.act(0).chooseModes(0, 1, 2);
    g.passAll();
    expect(birds(g)).toBe(1);
    g.expect.counters('riku', { '+1/+1': 1 });
    g.expect.zone('Island', 'exile', { seat: 0 });
    g.expect.life(0, 43);
  });

  test('a spree spell is modal: two modes paid for make X two', () => {
    const g = board(SPREE.name);
    g.act(0).cast(SPREE.name, { modes: [0, 1], pay: true });
    expect(modesOf(g).max).toBe(2);
    g.act(0).chooseModes(2);
    g.passAll();
    expect(birds(g)).toBe(1);
    g.expect.life(0, 43);
  });

  test('a spell that is not modal does not trigger it', () => {
    const g = board(PLAIN.name);
    g.act(0).cast(PLAIN.name, { pay: true });
    expect(g.state.pending?.kind).not.toBe('chooseModes');
    g.expect.stack([PLAIN.name]);
    g.passAll();
    g.expect.life(0, 41);
    expect(birds(g)).toBe(0);
  });

  test('an opponent’s modal spell does not trigger it (three seats)', () => {
    const g = board(CHOOSE_ONE.name, 1, 3);
    g.act(1).cast(CHOOSE_ONE.name, { modes: [0], pay: true });
    expect(g.state.pending?.kind).not.toBe('chooseModes');
    g.expect.stack([CHOOSE_ONE.name]);
    g.passAll();
    g.expect.life(1, 41);
    expect(birds(g)).toBe(0);
  });
});
