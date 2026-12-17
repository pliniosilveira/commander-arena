// "Sacrifice three artifact tokens with different names" (Transmutation Font, CR 201.2, 701.21a, 118.3, 602.2b): validateCard for the cost `sacrifice` with `differentNames`, and
// the engine's own payment of it: the ability is offered only with that many different names, the decision lists only sets with no name twice, and the answer that repeats a name is
// refused. Cards are SYNTHETIC, defined here.
import { describe, expect, test } from 'vitest';
import { getLegalActions } from '../src/api';
import type { Ability, Cost, Effect } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import type { CardDefinition } from '../src/cards/definition';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type ScenarioGame, scenario } from '../src/testing';

const TOKENS = { token: true, types: ['artifact' as const] };
const DRAW: Effect = { kind: 'draw', player: { kind: 'you' }, count: 1 };
const NAMES: Cost = { kind: 'sacrifice', what: TOKENS, count: 3, differentNames: true };

const artifact = (name: string, abilities: readonly Ability[]): CardDefinition =>
  singleFace({
    name,
    manaCost: ['1'],
    types: ['artifact'],
    colors: [],
    colorIdentity: [],
    oracleText: 'test',
    abilities,
  });

const activated = (cost: readonly Cost[]): Ability => ({ kind: 'activated', cost, effect: DRAW });

describe('a sacrifice with different names', () => {
  test('is valid as the cost of an activated ability with a count of 2 or more', () => {
    expect(validateCard(artifact('SYNTHETIC Names A', [activated([NAMES])]))).toEqual([]);
  });

  test('is not valid without a count, for this permanent, with X, any number or alongside, or as the cost of a spell', () => {
    const bad = (cost: Cost) =>
      validateCard(artifact('SYNTHETIC Names B', [activated([cost])])).length;
    expect(bad({ kind: 'sacrifice', what: TOKENS, differentNames: true })).toBeGreaterThan(0);
    expect(
      bad({ kind: 'sacrifice', what: { kind: 'this' }, count: 2, differentNames: true }),
    ).toBeGreaterThan(0);
    expect(
      bad({ kind: 'sacrifice', what: TOKENS, countX: true, differentNames: true }),
    ).toBeGreaterThan(0);
    expect(
      bad({
        kind: 'sacrifice',
        what: TOKENS,
        count: 2,
        alongside: [{ types: ['land'] }],
        differentNames: true,
      }),
    ).toBeGreaterThan(0);
    const spell = singleFace({
      name: 'SYNTHETIC Names Spell',
      manaCost: ['1'],
      types: ['instant'],
      colors: [],
      colorIdentity: [],
      oracleText: 'test',
      spell: { effect: DRAW },
      additionalCosts: [{ kind: 'sacrifice', what: { types: ['artifact'] }, differentNames: true }],
    });
    expect(validateCard(spell).length).toBeGreaterThan(0);
  });
});

const FONT = artifact('SYNTHETIC Names Font', [activated([NAMES])]);
const MAKERS = ['Food', 'Clue', 'Treasure'] as const;
const maker = (preset: (typeof MAKERS)[number]): CardDefinition =>
  artifact(`SYNTHETIC Names ${preset} Maker`, [
    {
      kind: 'activated',
      cost: [{ kind: 'mana', symbols: ['0'] }],
      effect: { kind: 'createToken', token: { kind: 'preset', preset }, count: 1 },
    },
  ]);

/** Seat 0 has the Font and the makers; `made` tokens are made in order, then the game is at the main phase. */
function game(seats: 2 | 3 | 4, made: readonly (typeof MAKERS)[number][]): ScenarioGame {
  let b = scenario({ seats }).define(FONT);
  for (const preset of MAKERS) b = b.define(maker(preset));
  b = b.seat(0).library('Plains', 'Plains').battlefield(FONT.name);
  for (const preset of MAKERS) b = b.battlefield(`SYNTHETIC Names ${preset} Maker`);
  let next = b;
  for (let s = 1; s < seats; s += 1) next = next.seat(s as 1 | 2 | 3).library('Plains', 'Plains');
  const g = next.build();
  for (const preset of made) {
    g.act(0).activate(`SYNTHETIC Names ${preset} Maker`, { pay: true });
    g.passAll();
  }
  return g;
}

const offered = (g: ScenarioGame): boolean => {
  const font = g.object(FONT.name);
  return getLegalActions(g.state, 0).some((a) => a.kind === 'activate' && a.object === font.id);
};

describe('paying a sacrifice with different names', () => {
  test.each([2, 3, 4] as const)('two names are not enough, three are (%i seats)', (seats) => {
    expect(offered(game(seats, ['Food', 'Food', 'Food', 'Clue']))).toBe(false);
    expect(offered(game(seats, ['Food', 'Clue', 'Treasure']))).toBe(true);
  });

  test('exactly three tokens of three names are sacrificed without a question', () => {
    const g = game(2, ['Food', 'Clue', 'Treasure']);
    g.act(0).activate(FONT.name);
    expect(g.state.pending?.kind).not.toBe('choosePermanent');
    g.passAll();
    // The tokens are gone (a token that leaves the battlefield ceases to exist, CR 111.7).
    const left = Object.values(g.state.objects).filter(
      (o) => o.zone === 'battlefield' && o.token !== null,
    );
    expect(left).toEqual([]);
  });

  test('with more tokens the decision carries the names and the listed answers never repeat one', () => {
    const g = game(2, ['Food', 'Food', 'Clue', 'Treasure', 'Treasure']);
    g.act(0).activate(FONT.name);
    const d = g.state.pending;
    if (d?.kind !== 'choosePermanent') throw new Error('expected choosePermanent');
    expect([d.min, d.max]).toEqual([3, 3]);
    expect(Object.values(d.distinctNames ?? {}).sort()).toEqual([
      'Clue',
      'Food',
      'Food',
      'Treasure',
      'Treasure',
    ]);
    for (const a of getLegalActions(g.state, 0)) {
      if (a.kind !== 'choosePermanents') continue;
      expect(new Set(a.objects.map((id) => d.distinctNames?.[id])).size).toBe(a.objects.length);
    }
    const foods = d.legal.filter((id) => d.distinctNames?.[id] === 'Food');
    const clue = d.legal.find((id) => d.distinctNames?.[id] === 'Clue') ?? '';
    // Two Food tokens and a Clue repeat a name: refused, and the cost is still unpaid.
    expect(() => g.act(0).choosePermanents(...foods, clue)).toThrow();
    g.expect.pending('choosePermanent', 0);
    const treasure = d.legal.find((id) => d.distinctNames?.[id] === 'Treasure') ?? '';
    g.act(0).choosePermanents(foods[0] ?? '', clue, treasure);
    g.passAll();
    g.expect.invariants();
  });
});
