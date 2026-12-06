// Vampiric Bloodline deck (Midnight Arsonist): "artifacts without mana abilities" as an engine filter (`ObjectFilter.noManaAbilities`).
// Pins: CR 605.1a (an activated ability with no target that could add mana is a mana ability), CR 605.1b (a triggered ability with no target that triggers from a mana ability and could
// add mana is one too; the rulings of 2021-11-19 say so for Midnight Arsonist), CR 613.8 (a filter read after layer 6 is refused in a static ability's subject).
// Cards: SYNTHETIC artifacts of this file. The CR text is not in this checkout: the rules are cited as nearby code cites them.
import { describe, expect, test } from 'vitest';
import type { Ability, ObjectFilter } from '../src/ast/types';
import { validateCard } from '../src/index';
import { matchesFilter } from '../src/rules/select';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const ROCK = 'SYNTHETIC Mana Rock'; // {T}: Add {G}.
const REFLECTION = 'SYNTHETIC Mana Echo'; // Whenever a land is tapped for mana, add {G}: a triggered mana ability.
const PLAIN = 'SYNTHETIC Plain Relic';
const TICKER = 'SYNTHETIC Ticker'; // {T}: You gain 1 life. An activated ability that is no mana ability.
const FILLER = Array.from({ length: 12 }, () => 'Plains');

const artifact = (name: string, abilities: readonly Ability[]) =>
  singleFaceCard({
    name,
    manaCost: ['1'],
    types: ['artifact'],
    colors: [],
    colorIdentity: [],
    oracleText: '',
    abilities,
  });

const cards = [
  artifact(ROCK, [
    { kind: 'mana', cost: [{ kind: 'tap' }], production: { kind: 'fixed', mana: ['G'] } },
  ]),
  artifact(REFLECTION, [
    {
      kind: 'triggered',
      trigger: { kind: 'tappedForMana', what: { types: ['land'] }, by: 'tapper' },
      effect: { kind: 'addMana', mana: { kind: 'fixed', mana: ['G'] } },
    },
  ]),
  artifact(PLAIN, []),
  artifact(TICKER, [
    {
      kind: 'activated',
      cost: [{ kind: 'tap' }],
      effect: { kind: 'gainLife', amount: 1, player: { kind: 'you' } },
    },
  ]),
];

const WITHOUT: ObjectFilter = { types: ['artifact'], noManaAbilities: true };

function board() {
  let b = scenario({ seats: 3 });
  for (const c of cards) b = b.define(c);
  b.seat(0).library(...FILLER);
  b.seat(0).battlefield(ROCK, REFLECTION, PLAIN, TICKER);
  b.seat(1).library(...FILLER);
  b.seat(1).battlefield(PLAIN, ROCK);
  b.seat(2).library(...FILLER);
  return b.at('precombatMain', { active: 0 }).build();
}

describe('"artifacts without mana abilities" (CR 605.1)', () => {
  test('the cards are valid', () => {
    for (const c of cards) expect(validateCard(c)).toEqual([]);
  });

  test('an artifact with a mana ability, activated or triggered, is out; one with other abilities or none stays', () => {
    const g = board();
    const kept = (name: string, seat: number) =>
      g
        .find({ name })
        .filter((o) => o.owner === seat)
        .every((o) =>
          matchesFilter(
            g.state,
            o,
            { zone: 'battlefield', ...WITHOUT },
            { controller: 0, source: null },
          ),
        );
    expect(kept(ROCK, 0)).toBe(false);
    expect(kept(REFLECTION, 0)).toBe(false);
    expect(kept(PLAIN, 0)).toBe(true);
    expect(kept(TICKER, 0)).toBe(true);
    expect(kept(PLAIN, 1)).toBe(true);
    expect(kept(ROCK, 1)).toBe(false);
  });

  test('without the filter every artifact matches, so the test is about the mana abilities alone', () => {
    const g = board();
    for (const name of [ROCK, REFLECTION, PLAIN, TICKER]) {
      const [o] = g.find({ name });
      if (o === undefined) throw new Error(name);
      expect(
        matchesFilter(
          g.state,
          o,
          { zone: 'battlefield', types: ['artifact'] },
          { controller: 0, source: null },
        ),
      ).toBe(true);
    }
  });

  test('"without mana abilities" cannot name the subject of a static ability (CR 613.8)', () => {
    const bad = singleFaceCard({
      name: 'SYNTHETIC Bad Lord',
      manaCost: ['1'],
      types: ['enchantment'],
      colors: [],
      colorIdentity: [],
      oracleText: '',
      abilities: [
        {
          kind: 'static',
          static: {
            kind: 'modifyPt',
            subject: { kind: 'filter', filter: { types: ['creature'], noManaAbilities: true } },
            power: 1,
            toughness: 1,
          },
        },
      ],
    });
    expect(validateCard(bad).length).toBeGreaterThan(0);
  });
});
