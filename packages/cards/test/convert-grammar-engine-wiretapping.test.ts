// Wiretapping (issue 1164): the REAL card of the golden corpus, read through the grammar only and played through applyAction. "Whenever you draw your first card during each
// of your draw steps, draw a card. Then if you have nine or more cards in hand, you may play the exiled card without paying its mana cost." is the engine's `drawn` trigger with
// `firstInDrawStep` (CR 504.1, 121.1, 603.2: only the first draw the player makes in their own draw step), a draw, and a test of the hand made as the ability resolves, after
// that draw (CR 608.2c; not an intervening "if"), under which the card hideaway exiled is played free (CR 702.75a, 608.2g). Stand-ins are the engine's real fixtures.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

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

const WIRETAPPING = real('Wiretapping');
const BEARS = 'Grizzly Bears';
const DIVINATION = 'Divination'; // {2}{U}: draw two cards
const FILLER = ['Island', 'Plains', 'Swamp', 'Forest'] as const;

const handOf = (g: { state: { seats: readonly { hand: readonly unknown[] }[] } }) =>
  g.state.seats[0]?.hand.length ?? 0;

/**
 * Wiretapping cast and resolved, the Bears exiled under it, seat 0 holding `held` cards besides (at most 7, so the cleanup keeps them all), and the game at seat 0's
 * next draw step, after its turn-based draw (the trigger waits on the stack).
 */
function drawStep(held: number, extra: readonly string[] = []) {
  const g = scenario()
    .define(WIRETAPPING)
    .seat(0)
    .hand(WIRETAPPING.name, ...extra)
    .hand('Island', { count: held - extra.length })
    .battlefield('Island', { count: 5 })
    .library(BEARS, ...FILLER, ...FILLER, ...FILLER, ...FILLER)
    .seat(1)
    .library(...FILLER, ...FILLER, ...FILLER)
    .at('precombatMain', { active: 0 })
    .build();
  g.act(0).cast(WIRETAPPING.name, { pay: true });
  g.passAll();
  expect(g.state.pending?.kind).toBe('chooseCards');
  g.act(0).chooseCards(BEARS);
  g.expect.zone(BEARS, 'exile', { seat: 0 });
  expect(handOf(g)).toBe(held);
  const turn = g.state.turn.number;
  // Seat 1's draw step: an opponent's draw does not trigger it ("you").
  g.advanceTo('draw', { turn: turn + 1 });
  expect(g.state.stack).toHaveLength(0);
  g.advanceTo('draw', { turn: turn + 2 });
  expect(g.state.turn.activeSeat).toBe(0);
  return g;
}

describe('Wiretapping', () => {
  test('reads as Hideaway 5 and a draw trigger limited to the first draw of the draw step', () => {
    const abilities = WIRETAPPING.faces[0]?.abilities ?? [];
    expect(abilities.map((a) => a.kind)).toEqual(['keyword', 'triggered']);
    const trigger = abilities[1];
    expect(trigger?.kind === 'triggered' ? trigger.trigger : null).toEqual({
      kind: 'drawn',
      who: 'you',
      firstInDrawStep: true,
    });
  });

  test('the turn-based draw triggers it: a card is drawn, and with nine in hand after it the exiled card is played free', () => {
    const g = drawStep(7);
    // 7 held + the draw of the step = 8; the trigger's draw makes 9.
    expect(handOf(g)).toBe(8);
    expect(g.state.stack).toHaveLength(1);
    g.passAll();
    expect(handOf(g)).toBe(9);
    expect(g.state.pending?.kind).toBe('chooseCards');
    g.act(0).chooseCards(BEARS);
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('the test is made after the draw (not an intervening if): eight before it resolves is nine after, and the play may be declined', () => {
    const g = drawStep(7);
    g.passAll();
    expect(g.state.pending?.kind).toBe('chooseCards');
    g.act(0).chooseCards();
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 0 });
  });

  test('eight cards after the draw: the card is drawn but nothing is offered', () => {
    const g = drawStep(6);
    g.passAll();
    expect(handOf(g)).toBe(8);
    expect(g.state.pending?.kind).not.toBe('chooseCards');
    g.expect.zone(BEARS, 'exile', { seat: 0 });
  });

  test('its own draw is not the first of the step: it triggers once, not again', () => {
    const g = drawStep(6);
    g.passAll();
    expect(g.state.stack).toHaveLength(0);
    expect(handOf(g)).toBe(8);
  });

  test('a draw in the main phase does not trigger it', () => {
    const g = drawStep(6, [DIVINATION]);
    g.passAll();
    expect(handOf(g)).toBe(8);
    // Divination in the main phase: two draws, none of them in a draw step.
    g.advanceTo('precombatMain');
    g.act(0).cast(DIVINATION, { pay: true });
    g.passAll();
    expect(handOf(g)).toBe(9);
    expect(g.state.stack).toHaveLength(0);
    expect(g.state.pending?.kind).not.toBe('chooseCards');
    g.expect.zone(BEARS, 'exile', { seat: 0 });
  });
});
