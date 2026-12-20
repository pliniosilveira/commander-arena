// "Pay 1 life: Exile the top card of your library face down. Put that card into your hand at the beginning of your next end step." (Necropotence). The REAL Oracle text (the golden
// corpus's golden.jsonl) goes through the grammar as a card with no override and is played through applyAction. Pins: CR 406.3 (face down in exile), CR 603.7 and 603.7a (a delayed
// triggered ability; this turn's end step counts when it has not begun), CR 603.7c and 400.7j (it is about the card in exile), the card's ruling (it still triggers when Necropotence has
// left the battlefield), CR 119.4 (life paid).
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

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

const NECRO = real('Necropotence');
const TOP = 'Grizzly Bears';
const SHATTER = parsed('SYNTHETIC NP Unmaking', 'Instant', 'Destroy target enchantment.', {
  manaCost: '{G}',
  colors: ['G'],
});
const LIB = Array.from({ length: 10 }, () => 'Swamp');

function board(active: 0 | 1 = 0) {
  return scenario({ seats: 2 })
    .define(NECRO)
    .define(SHATTER)
    .seat(0)
    .library(TOP, ...LIB)
    .battlefield(NECRO.name)
    .seat(1)
    .library(...LIB)
    .hand(SHATTER.name)
    .battlefield('Forest', { count: 2 })
    .at('precombatMain', { active, turn: 3 })
    .build();
}

describe('Necropotence: pay 1 life, exile the top card face down, put it into your hand at your next end step', () => {
  test('the card is valid', () => {
    expect(validateCard(NECRO)).toEqual([]);
  });

  test('the card is exiled face down, stays there until the end step, then goes to the hand', () => {
    const g = board();
    const life = g.state.seats[0]?.life ?? 0;
    g.act(0).activate(NECRO.name, { pay: true });
    g.passAll();
    expect(g.state.seats[0]?.life).toBe(life - 1);
    g.expect.zone(TOP, 'exile', { seat: 0 });
    expect(g.object({ name: TOP, seat: 0 }).exiledFaceDown).toBe(true);
    g.advanceTo('end');
    g.passAll();
    g.expect.zone(TOP, 'hand', { seat: 0 });
    g.expect.invariants();
  });

  test('activated on an opponent turn, the card waits for its controller own end step, not the opponent one', () => {
    const g = board(1);
    g.act(1).pass();
    g.act(0).activate(NECRO.name, { pay: true });
    g.passAll();
    g.expect.zone(TOP, 'exile', { seat: 0 });
    // The opponent's end step: nothing triggers (the stack is empty as it begins), the card stays exiled.
    g.advanceTo('end');
    expect(g.state.turn.number).toBe(3);
    expect(g.state.stack).toHaveLength(0);
    g.expect.zone(TOP, 'exile', { seat: 0 });
    g.advanceTo('end', { turn: 4 });
    g.passAll();
    g.expect.zone(TOP, 'hand', { seat: 0 });
  });

  test('the delayed ability still triggers after Necropotence leaves the battlefield (the card ruling)', () => {
    const g = board();
    g.act(0).activate(NECRO.name, { pay: true });
    g.passAll();
    g.act(0).pass();
    g.act(1)
      .cast(SHATTER.name, { targets: [NECRO.name] })
      .pay();
    g.passAll();
    g.expect.zone(NECRO.name, 'graveyard', { seat: 0 });
    g.advanceTo('end');
    g.passAll();
    g.expect.zone(TOP, 'hand', { seat: 0 });
  });

  test('two cards, or the cards face up, are not read', () => {
    expect(
      dropped(
        'Pay 1 life: Exile the top two cards of your library face down. Put that card into your hand at the beginning of your next end step.',
        'enchantment',
      ).text,
    ).toMatch(/that card/);
  });
});
