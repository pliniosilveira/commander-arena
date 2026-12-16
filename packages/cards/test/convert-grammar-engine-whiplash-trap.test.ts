// The Arcane Maelstrom deck, group 5 (Whiplash Trap): the real Oracle wording "If an opponent had two or more creatures enter the battlefield under their control this turn, you may pay {U}
// rather than pay this spell's mana cost." (the name replaced by ~ where the text said its own) goes through the grammar as a SYNTHETIC card with no override and is played through
// applyAction, so the nodes the parser writes are what the engine runs. Tables of three and four seats: the opponents' entries are counted one opponent at a time.
// Pins: CR 118.9 (an alternative cost, chosen as the spell is cast; optional even when its condition holds), CR 601.2b and 601.2f (the cost chosen and the total paid as the spell is cast),
// CR 400.7 and 110.2 (a permanent that entered under an opponent's control still entered, whatever became of it), CR 102.2 (every other player is an opponent), CR 202.3 (the mana value
// is that of the mana cost). Rulings (2009-10-01, Scryfall, research only): the Trap may be cast for its normal cost though its condition is met; its mana value does not change.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const trap = parsed(
  'SYNTHETIC Whiplash Trap',
  'Instant — Trap',
  "If an opponent had two or more creatures enter the battlefield under their control this turn, you may pay {U} rather than pay ~'s mana cost.\nReturn two target creatures to their owners' hands.",
  { manaCost: '{3}{U}{U}', colors: ['U'] },
);

const BEARS = 'SYNTHETIC Flash Bear'; // {1}{G}, flash: it can enter on any player's turn
const LIBRARY = Array.from({ length: 8 }, () => 'Island');

test('is a valid card and the alternative cost reads one opponent at a time', () => {
  expect(validateCard(trap)).toEqual([]);
  expect(trap.faces[0]?.alternativeCosts).toEqual([
    {
      kind: 'payMana',
      cost: [{ kind: 'mana', symbols: ['U'] }],
      condition: {
        kind: 'enteredThisTurn',
        count: 2,
        types: ['creature'],
        opponent: true,
        perOpponent: true,
      },
    },
  ]);
});

/**
 * Seat 0 is the active player, holds the Trap and `islands` Islands. `entries[s]` Flash Bears are cast by seat `s` from seat 1 on, in turn order (each seat passes the priority on after its
 * casts), then everything resolves and seat 0 has the priority again.
 */
const board = (seats: 2 | 3 | 4, entries: readonly number[], islands = 1) => {
  let b = scenario({ seats })
    .define(trap)
    .seat(0)
    .library(...LIBRARY)
    .hand(trap.name)
    .battlefield('Island', { count: islands });
  for (let s = 1; s < seats; s += 1) {
    const mine = entries[s] ?? 0;
    b = b.seat(s as 1 | 2 | 3).library(...LIBRARY);
    if (mine > 0)
      b = b
        .hand(...Array.from({ length: mine }, () => BEARS))
        .battlefield('Forest', { count: mine * 2 });
  }
  const g = b.at('precombatMain', { active: 0, priority: 1 }).build();
  for (let s = 1; s < seats; s += 1) {
    for (let i = 0; i < (entries[s] ?? 0); i += 1)
      g.act(s as 1 | 2 | 3).cast(`${BEARS}[0]`, { pay: true });
    if (s < seats - 1) g.act(s as 1 | 2 | 3).pass();
  }
  g.passAll();
  return g;
};

describe.each([2, 3, 4] as const)('%i seats: one opponent with two creatures entering', (seats) => {
  test('the Trap is cast for {U} and returns two creatures to their owners hands', () => {
    const entries = Array.from({ length: seats }, (_, s) => (s === seats - 1 ? 2 : 0));
    const g = board(seats, entries);
    const last = (seats - 1) as 1 | 2 | 3;
    g.act(0).cast(trap.name, {
      alternative: 'payMana',
      targets: [
        { name: BEARS, seat: last, zone: 'battlefield', nth: 0 },
        { name: BEARS, seat: last, zone: 'battlefield', nth: 1 },
      ],
      pay: true,
    });
    g.passAll();
    expect(g.find({ name: BEARS, zone: 'hand', seat: last })).toHaveLength(2);
    g.expect.zone(trap.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });
});

describe('the entries of the opponents are never added together', () => {
  test('three seats, one creature each: no alternative cost, and one Island cannot pay the full cost', () => {
    const g = board(3, [0, 1, 1]);
    expect(g.find({ name: BEARS, zone: 'battlefield' })).toHaveLength(2);
    expect(g.act(0).try.cast(trap.name, { alternative: 'payMana' }).ok).toBe(false);
    g.expect.illegal(0, { cast: trap.name });
  });

  test('four seats, one creature each', () => {
    const g = board(4, [0, 1, 1, 1]);
    expect(g.act(0).try.cast(trap.name, { alternative: 'payMana' }).ok).toBe(false);
  });

  test('four seats, three entries on one opponent and one on another: the first is enough', () => {
    const g = board(4, [0, 3, 1, 0]);
    expect(g.act(0).try.cast(trap.name, { alternative: 'payMana' }).ok).toBe(true);
  });

  test('without any creature entering the alternative cost is not offered', () => {
    const g = board(3, [0, 0, 0]);
    expect(g.act(0).try.cast(trap.name, { alternative: 'payMana' }).ok).toBe(false);
  });
});

describe('the alternative cost is optional and changes only what is paid (CR 118.9)', () => {
  test('with the condition met and five Islands the ordinary cost can be paid', () => {
    const g = board(3, [0, 2, 0], 5);
    const last = 1 as const;
    g.act(0).cast(trap.name, {
      targets: [
        { name: BEARS, seat: last, zone: 'battlefield', nth: 0 },
        { name: BEARS, seat: last, zone: 'battlefield', nth: 1 },
      ],
      pay: true,
    });
    expect(g.find({ name: 'Island', zone: 'battlefield' }).every((o) => o.tapped)).toBe(true);
  });

  test('the alternative cost taps a single Island and the spell keeps the mana cost {3}{U}{U} (CR 202.3)', () => {
    const g = board(3, [0, 2, 0], 5);
    g.act(0).cast(trap.name, {
      alternative: 'payMana',
      targets: [
        { name: BEARS, seat: 1, zone: 'battlefield', nth: 0 },
        { name: BEARS, seat: 1, zone: 'battlefield', nth: 1 },
      ],
      pay: true,
    });
    expect(g.find({ name: 'Island', zone: 'battlefield' }).filter((o) => o.tapped)).toHaveLength(1);
    expect(g.view(0).stack.find((o) => o.name === trap.name)?.manaCost).toEqual(['3', 'U', 'U']);
  });
});
