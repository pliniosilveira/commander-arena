// "Spells your opponents cast that target this creature cost an additional 3 life to cast. Whenever another creature you control enters, this creature deals damage equal to that
// creature's power to any target." (Terror of the Peaks). The REAL Oracle text (the golden corpus's golden.jsonl) goes through the grammar as a card with no override and is played
// through applyAction. Pins: CR 601.2c and 601.2f (the targets are chosen before the total cost is determined, and the tax is part of it), CR 119.4 (life can be paid only if the life
// total is at least the payment), CR 603.6a (an enters trigger), and the card's ruling (the damage is the entering creature's power as the ability resolves).
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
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

const TERROR = real('Terror of the Peaks');
const BOLT = 'Lightning Bolt';
const LIB = Array.from({ length: 10 }, () => 'Mountain');

/** Seat 0 controls Terror of the Peaks; seat 1, at `life`, holds a Lightning Bolt and a Mountain. */
function board(life = 40) {
  return scenario({ seats: 2 })
    .define(TERROR)
    .seat(0)
    .library(...LIB)
    .battlefield(TERROR.name, { label: 'terror' })
    .hand(BOLT, 'Grizzly Bears')
    .battlefield('Mountain')
    .battlefield('Forest', { count: 2 })
    .seat(1)
    .life(life)
    .library(...LIB)
    .hand(BOLT)
    .battlefield('Mountain')
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
}

describe('Terror of the Peaks: 3 life more for spells opponents aim at it; damage equal to the power of each creature that enters', () => {
  test('the card is valid', () => {
    expect(validateCard(TERROR)).toEqual([]);
  });

  test("an opponent's spell that targets it costs its mana and 3 life", () => {
    const g = board();
    g.act(0).pass();
    g.act(1).cast({ name: BOLT, seat: 1 }, { targets: ['terror'], pay: true });
    expect(g.state.seats[1]?.life).toBe(37);
    g.passAll();
    g.expect.invariants();
  });

  test('an opponent with less than 3 life cannot aim it at Terror, but can at a player', () => {
    const g = board(2);
    g.act(0).pass();
    // The spell goes on the stack and the targets are asked (CR 601.2a, 601.2c): Terror is not offered, since the cost with it could not be paid (CR 601.2h).
    g.act(1).cast({ name: BOLT, seat: 1 });
    const pending = g.state.pending;
    const legal = pending?.kind === 'targets' ? (pending.specs[0]?.legal ?? []) : [];
    expect(legal.some((t) => t.kind === 'object' && t.id === g.object('terror').id)).toBe(false);
    expect(legal.some((t) => t.kind === 'player' && t.seat === 0)).toBe(true);
    g.act(1).chooseTargets({ player: 0 });
    expect(g.state.seats[1]?.life).toBe(2);
  });

  test("its controller's own spell that targets it costs no life", () => {
    const g = board();
    g.act(0).cast({ name: BOLT, seat: 0 }, { targets: ['terror'], pay: true });
    expect(g.state.seats[0]?.life).toBe(40);
  });

  test('another creature entering deals damage equal to its power to any target', () => {
    const g = board();
    g.act(0).cast('Grizzly Bears', { pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    expect(g.state.seats[1]?.life).toBe(38);
    g.expect.invariants();
  });

  test('a tax of life with another part is not read', () => {
    expect(
      dropped(
        'Spells your opponents cast that target ~ cost an additional 3 life and {1} to cast.',
        'creature',
      ).text,
    ).toMatch(/additional 3 life/);
  });
});
