// "If an opponent cast three or more spells this turn, you may pay {0} rather than pay this spell's mana cost. Exile any number of target spells." (Mindbreak Trap). The REAL Oracle text
// (the golden corpus's golden.jsonl) goes through the grammar as a card with no override and is played through applyAction. Pins: CR 118.9 and 601.2b (an alternative cost, its
// condition read as the spell is cast), CR 601.2i (a spell is cast once its costs are paid, resolved or not), CR 115.1 and 601.2c (any number of targets), CR 406.1 (an exiled spell
// leaves the stack and does not resolve), and the card's rulings: one opponent must have cast all three spells.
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
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const TRAP = real('Mindbreak Trap');
const BOLT = 'Lightning Bolt';
const LIB = Array.from({ length: 10 }, () => 'Island');

/** Seat 0 holds Mindbreak Trap and no land; each opponent seat in `bolts` casts that many Lightning Bolts at seat 0, one after another, on seat 1's turn. */
function board(bolts: readonly number[]) {
  let b = scenario({ seats: bolts.length + 1 })
    .define(TRAP)
    .seat(0)
    .library(...LIB)
    .hand(TRAP.name);
  bolts.forEach((n, i) => {
    b = b.seat((i + 1) as 1 | 2 | 3).library(...LIB);
    if (n > 0) b = b.hand(...Array.from({ length: n }, () => BOLT));
    if (n > 0) b = b.battlefield('Mountain', { count: n });
  });
  const g = b.at('precombatMain', { active: 1, turn: 2 }).build();
  bolts.forEach((n, i) => {
    const seat = (i + 1) as 1 | 2 | 3;
    for (let k = 0; k < n; k += 1) {
      g.act(seat).cast(
        { name: BOLT, seat, zone: 'hand', nth: 0 },
        { targets: [{ player: 0 }], pay: true },
      );
      // The caster holds priority after casting (CR 117.3c); handing it on lets the next seat act.
      if (k === n - 1) g.act(seat).pass();
    }
  });
  return g;
}

const onStack = (seat: 1 | 2 | 3, nth: number) => ({
  name: BOLT,
  seat,
  zone: 'stack' as const,
  nth,
});

describe('Mindbreak Trap: {0} after an opponent cast three spells; exile any number of target spells', () => {
  test('the card is valid', () => {
    expect(validateCard(TRAP)).toEqual([]);
  });

  test('after one opponent cast three spells it is cast for {0} and exiles all three', () => {
    const g = board([3]);
    g.act(0).cast(TRAP.name, {
      alternative: 'payMana',
      targets: [onStack(1, 0), onStack(1, 1), onStack(1, 2)],
      pay: true,
    });
    g.passAll();
    g.passAll();
    g.expect.zone(BOLT, 'exile', { seat: 1, count: 3 });
    expect(g.state.seats[0]?.life).toBe(40);
    g.expect.invariants();
  });

  test('it may exile only some of the spells; the others resolve', () => {
    const g = board([3]);
    g.act(0).cast(TRAP.name, { alternative: 'payMana', targets: [onStack(1, 0)], pay: true });
    for (let i = 0; i < 4; i += 1) g.passAll();
    g.expect.zone(BOLT, 'exile', { seat: 1, count: 1 });
    expect(g.state.seats[0]?.life).toBe(34);
  });

  test('two spells are not enough for the alternative cost', () => {
    const g = board([2]);
    expect(g.act(0).try.cast(TRAP.name, { alternative: 'payMana' }).ok).toBe(false);
  });

  test('three opponents casting one spell each are not enough', () => {
    const g = board([1, 1, 1]);
    expect(g.act(0).try.cast(TRAP.name, { alternative: 'payMana' }).ok).toBe(false);
  });
});
