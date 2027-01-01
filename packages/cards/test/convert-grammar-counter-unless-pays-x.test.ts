// "Counter target spell unless its controller pays {X}." (Spectral Denial, Clash of Wills, Logic Knot; CR 701.6, 118.12a, 107.3a, 608.2c). SYNTHETIC counterspells with the real wording:
// X is the number announced for the counterspell, and the controller of the target may pay that much generic mana as it resolves.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const DENIAL = parsed(
  'SYNTHETIC Spectral Denial',
  'Instant',
  'Counter target spell unless its controller pays {X}.',
  { manaCost: '{X}{U}', colors: ['U'] },
);
const BEARS = 'Grizzly Bears'; // 2/2, {1}{G}

const status = (text: string) =>
  parseOnly(
    syntheticCard({
      name: 'SYNTHETIC X',
      typeLine: 'Instant',
      manaCost: '{X}{U}',
      oracleText: text,
    }),
  ).support.status;

/** Seat 0 casts the Bears with `lands`; seat 1 counters them with `x` announced. */
function stack(x: number, lands: readonly string[]) {
  const g = scenario()
    .define(DENIAL)
    .seat(0)
    .hand(BEARS)
    .battlefield(...lands)
    .seat(1)
    .hand(DENIAL.name)
    .battlefield('Island', 'Island', 'Island', 'Island')
    .build();
  g.act(0).cast(BEARS, { pay: true });
  g.act(0).pass();
  g.act(1).cast(DENIAL.name, { targets: [{ name: BEARS, zone: 'stack' }], x, pay: true });
  return g;
}

describe('what is read', () => {
  test('a lone {X}', () => {
    expect(validateCard(DENIAL)).toEqual([]);
    expect(status('Counter target spell unless its controller pays {X}.')).toBe('supported');
    expect(status('Counter target noncreature spell unless its controller pays {X}.')).toBe(
      'supported',
    );
  });

  test.each([
    'Counter target spell unless its controller pays {X}{X}.',
    'Counter target spell unless its controller pays {X}{1}.',
    'Counter target spell unless that player pays {X}.',
    'Counter target spell unless you pay {X}.',
    'Counter target spell unless its controller pays {X} or 2 life.',
  ])('%s stays unread', (text) => {
    expect(status(text), text).not.toBe('supported');
  });
});

describe('in a game', () => {
  test('the controller of the target is asked for X and the spell resolves when it is paid', () => {
    const g = stack(2, ['Forest', 'Forest', 'Forest', 'Forest']);
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    const d = g.state.pending;
    if (d?.kind !== 'confirmOptional') throw new Error('expected confirmOptional');
    expect(d.cost).toEqual([{ kind: 'mana', symbols: ['2'] }]);
    g.act(0).accept();
    g.act(0).payAuto();
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('declining counters the spell, and a larger X is a larger price', () => {
    const declined = stack(2, ['Forest', 'Forest', 'Forest', 'Forest']);
    declined.passAll();
    declined.act(0).decline();
    declined.expect.zone(BEARS, 'graveyard', { seat: 0 });

    // X is 3 but only two Forests are left once the Bears are paid: nobody can pay, so it is countered without a question (CR 118.3).
    const broke = stack(3, ['Forest', 'Forest', 'Forest', 'Forest']);
    broke.passAll();
    broke.expect.zone(BEARS, 'graveyard', { seat: 0 });
  });

  test('X = 0 costs nothing: the spell is not countered', () => {
    const g = stack(0, ['Forest', 'Forest']);
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
  });
});
