// "Put target creature card from a graveyard onto the battlefield under your control. It gains indestructible. If it's your turn, scry 2." (Fated Return), the REAL card of the golden
// corpus read through the grammar only and played through applyAction (CR 110.2a, 611.2a, 500.1, 608.2c, 701.22). Stand-ins are SYNTHETIC (named so).
import { readFileSync } from 'node:fs';
import { type CardDefinition, getView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';
import { read, readAll } from './parser-p5-helpers';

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

const RETURN = real('Fated Return');
const BEAST = parsed('SYNTHETIC Beast', 'Creature — Beast', '', {
  manaCost: '{1}',
  power: '2',
  toughness: '2',
});
const FILLER = Array.from({ length: 30 }, () => 'Island');

describe('"If it\'s your turn, <instruction>"', () => {
  test('is a condition on the instruction, read as it runs', () => {
    const json = JSON.stringify(
      readAll("Draw a card. If it's your turn, scry 2.", 'instant').spell,
    );
    expect(json).toContain('"conditional"');
    expect(json).toContain('"yourTurn"');
  });

  test('a negation, another turn, or a phase is not read as "your turn"', () => {
    for (const text of [
      "Draw a card. If it's not your turn, scry 2.",
      "Draw a card. If it's an opponent's turn, scry 2.",
      "Draw a card. If it's your next turn, scry 2.",
    ]) {
      expect(read(text, 'instant').unparsed.length, text).toBeGreaterThan(0);
    }
  });

  const game = (active: 0 | 1) =>
    scenario({ seats: 3 })
      .define(RETURN)
      .define(BEAST)
      .seat(0)
      .hand(RETURN.name)
      .battlefield('Swamp', { count: 7 })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .graveyard(BEAST.name)
      .library(...FILLER)
      .at('precombatMain', { active, turn: 1 })
      .build();

  test('on your turn: the creature of another graveyard is yours, indestructible, and you scry 2', () => {
    const g = game(0);
    g.act(0).cast(RETURN.name, { pay: true, targets: [BEAST.name] });
    g.passAll();
    const back = getView(g.state, 0).battlefield.find((o) => o.name === BEAST.name);
    expect(back?.controller).toBe(0);
    expect(back?.owner).toBe(2);
    g.expect.derived(BEAST.name, { keywords: ['indestructible'] });
    expect(g.state.pending?.kind).toBe('arrangeCards');
    g.act(0).arrange({ top: ['Island[0]', 'Island[1]'] });
    expect(g.state.pending?.kind).not.toBe('arrangeCards');
    g.expect.invariants();
  });

  test('on another player’s turn: the same, and no scry', () => {
    const g = game(1);
    g.pass(1);
    g.pass(2);
    g.act(0).cast(RETURN.name, { pay: true, targets: [BEAST.name] });
    g.passAll();
    expect(getView(g.state, 0).battlefield.map((o) => o.name)).toContain(BEAST.name);
    g.expect.derived(BEAST.name, { keywords: ['indestructible'] });
    expect(g.state.pending?.kind).not.toBe('arrangeCards');
    g.expect.invariants();
  });
});
