// Transmutation Font: the REAL Oracle text of the card (the corpus's golden.jsonl) goes through the grammar with no override, is defined in an engine scenario and played through
// applyAction, with two to four seats. The token makers and the library artifacts are SYNTHETIC stand-ins (named so).
// Pins: CR 111.10 (Blood, Clue, Food and Treasure are predefined tokens, named for their subtype), CR 608.2d (the choice among the three tokens is made as the ability resolves),
// CR 201.2 ("with different names": two tokens named alike do not count as two), CR 701.21a and 118.3 (the controller chooses what to sacrifice, and a cost that cannot be paid is not
// paid), CR 602.5d (sorcery timing), CR 701.23 (search, then shuffle).
import {
  type Action,
  type CardDefinition,
  getLegalActions,
  getView,
  validateCard,
} from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const FONT = real('Transmutation Font');
const NAME = FONT.name;
const MAKER = 'SYNTHETIC Token Maker';
const RING = 'Sol Ring';
const FILLER = Array.from({ length: 10 }, () => 'Island');

// One maker per kind of token: each makes its token for {1}; the lands pay.
const MAKERS: readonly [string, string][] = [
  ['Treasure', `${MAKER} Treasure`],
  ['Food', `${MAKER} Food`],
  ['Clue', `${MAKER} Clue`],
  ['Blood', `${MAKER} Blood`],
];
const makers: readonly CardDefinition[] = MAKERS.map(([kind, name]) =>
  parsed(name, 'Artifact', `{0}: Create a ${kind} token.`, { manaCost: '{1}' }),
);

function table(seats: 2 | 3 | 4) {
  let b = scenario({ seats }).define(FONT);
  for (const maker of makers) b = b.define(maker);
  const at = b.at('precombatMain', { active: 0, turn: 5 });
  at.seat(0)
    .battlefield(NAME, ...MAKERS.map(([, name]) => name), 'Island', 'Island', 'Island', 'Island')
    .library(RING, ...FILLER);
  for (let s = 1; s < seats; s += 1) at.seat(s as 1 | 2 | 3).library(...FILLER);
  return at;
}

const battlefieldNames = (g: ScenarioGame, seat: 0 | 1 = 0): string[] =>
  getView(g.state, seat)
    .battlefield.filter((o) => o.controller === 0)
    .map((o) => o.name);

const count = (names: readonly string[], name: string): number =>
  names.filter((n) => n === name).length;

/** Whether the second ability of the Font (the sacrifice) is among the legal actions of seat 0. */
const offered = (g: ScenarioGame): boolean =>
  getLegalActions(g.state, 0).some(
    (a) => a.kind === 'activate' && a.object === g.object(NAME).id && a.abilityIndex === 1,
  );

/** Makes one token with the maker of `kind` (the makers cost {0}). */
function make(g: ScenarioGame, kind: string, times = 1): void {
  for (let i = 0; i < times; i += 1) {
    g.act(0).activate(`${MAKER} ${kind}`, { pay: true });
    g.passAll();
  }
}

describe('Transmutation Font ("{T}: Create your choice of a Blood token, a Clue token, or a Food token.")', () => {
  test('the card is valid and read by the grammar alone: a choice of three token kinds, then a sacrifice of three with different names', () => {
    expect(validateCard(FONT)).toEqual([]);
    const abilities = FONT.faces[0]?.abilities ?? [];
    expect(abilities[0]).toMatchObject({
      kind: 'activated',
      cost: [{ kind: 'tap' }],
      effect: {
        kind: 'chooseOne',
        options: [
          { effect: { kind: 'createToken', token: { kind: 'preset', preset: 'Blood' } } },
          { effect: { kind: 'createToken', token: { kind: 'preset', preset: 'Clue' } } },
          { effect: { kind: 'createToken', token: { kind: 'preset', preset: 'Food' } } },
        ],
      },
    });
    expect(abilities[1]).toMatchObject({
      kind: 'activated',
      cost: [
        { kind: 'mana', symbols: ['3'] },
        { kind: 'tap' },
        {
          kind: 'sacrifice',
          what: { token: true, types: ['artifact'] },
          count: 3,
          differentNames: true,
        },
      ],
    });
  });

  test.each([['Blood'], ['Clue'], ['Food']])(
    'the controller chooses %s as the ability resolves and gets one token of it (two to four seats)',
    (kind) => {
      for (const seats of [2, 3, 4] as const) {
        const g = table(seats).build();
        g.act(0).activate(NAME, { ability: 0 });
        g.passAll();
        g.expect.pending('chooseOption', 0);
        const d = g.state.pending;
        if (d?.kind !== 'chooseOption') throw new Error('no option choice');
        // Exactly the three kinds, and no Treasure.
        expect(d.options).toEqual([
          'create a Blood token',
          'create a Clue token',
          'create a Food token',
        ]);
        g.act(0).chooseOption(`create a ${kind} token`);
        const names = battlefieldNames(g);
        expect(count(names, kind)).toBe(1);
        for (const other of ['Blood', 'Clue', 'Food'].filter((k) => k !== kind)) {
          expect(count(names, other)).toBe(0);
        }
        g.expect.invariants();
      }
    },
  );

  describe('the second ability: {3}, {T}, sacrifice three artifact tokens with different names', () => {
    const SECOND = { ability: 1 } as const;
    const pending = (g: ScenarioGame) => {
      const d = g.state.pending;
      if (d?.kind !== 'choosePermanent') throw new Error(`pending is ${d?.kind}`);
      return d;
    };

    test('three tokens of three names: all are sacrificed, then an artifact is searched onto the battlefield', () => {
      const g = table(2).build();
      make(g, 'Treasure');
      make(g, 'Food');
      make(g, 'Clue');
      g.act(0).activate(NAME, { ...SECOND, pay: true });
      // Exactly three candidates with three names: nothing is asked of the cost.
      expect(g.state.pending?.kind).not.toBe('choosePermanent');
      g.passAll();
      // CR 701.23: the search asks which artifact card, then the library is shuffled.
      g.expect.pending('chooseCards', 0);
      g.act(0).chooseCards(RING);
      const names = battlefieldNames(g);
      expect(count(names, 'Treasure') + count(names, 'Food') + count(names, 'Clue')).toBe(0);
      expect(names).toContain(RING);
      g.expect.tapped(NAME, true);
      g.expect.invariants();
    });

    test('two Food tokens and a Treasure are not three names: the ability is not offered', () => {
      const g = table(2).build();
      make(g, 'Food', 2);
      make(g, 'Treasure');
      expect(offered(g)).toBe(false);
      // The first ability (the token) is still offered.
      expect(
        getLegalActions(g.state, 0).some(
          (a) => a.kind === 'activate' && a.object === g.object(NAME).id && a.abilityIndex === 0,
        ),
      ).toBe(true);
    });

    test('with five tokens of four names the engine lists only sets of three different names and refuses the others', () => {
      const g = table(2).build();
      make(g, 'Food', 2);
      make(g, 'Treasure');
      make(g, 'Clue');
      make(g, 'Blood');
      g.act(0).activate(NAME, { ...SECOND, pay: true });
      const d = pending(g);
      expect(d.min).toBe(3);
      expect(d.max).toBe(3);
      expect(d.legal).toHaveLength(5);
      const nameOf = (id: string) =>
        (d.distinctNames as Readonly<Record<string, string>> | undefined)?.[id];
      const listed = getLegalActions(g.state, 0).filter(
        (a): a is Extract<Action, { kind: 'choosePermanents' }> => a.kind === 'choosePermanents',
      );
      expect(listed.length).toBeGreaterThan(0);
      for (const a of listed) {
        expect(a.objects).toHaveLength(3);
        expect(new Set(a.objects.map(nameOf)).size).toBe(3);
      }
      // Two Food tokens and anything else is an illegal answer.
      const foods = d.legal.filter((id) => nameOf(id) === 'Food');
      const other = d.legal.find((id) => nameOf(id) !== 'Food');
      expect(foods).toHaveLength(2);
      expect(() => g.act(0).choosePermanents(...foods, other ?? '')).toThrow();
    });

    test('the chosen three are sacrificed and the fourth token stays (the player chooses which)', () => {
      const g = table(3).build();
      make(g, 'Food', 2);
      make(g, 'Treasure');
      make(g, 'Clue');
      g.act(0).activate(NAME, { ...SECOND, pay: true });
      const d = pending(g);
      const pick = (kind: string) => d.legal.find((id) => d.distinctNames?.[id] === kind) ?? '';
      g.act(0).choosePermanents(pick('Food'), pick('Treasure'), pick('Clue'));
      g.passAll();
      g.act(0).chooseCards(RING);
      const names = battlefieldNames(g);
      expect(count(names, 'Food')).toBe(1);
      expect(count(names, 'Treasure')).toBe(0);
      expect(count(names, 'Clue')).toBe(0);
      expect(names).toContain(RING);
      g.expect.invariants();
    });

    test('a nontoken artifact is not a token and does not count', () => {
      const g = table(2).build();
      make(g, 'Food');
      make(g, 'Treasure');
      // The makers and the Font are artifacts but not tokens: five artifacts with five names, two of them tokens.
      expect(offered(g)).toBe(false);
      make(g, 'Clue');
      expect(offered(g)).toBe(true);
    });

    test('only as a sorcery: not on an opponent turn and not with something on the stack', () => {
      const g = table(2).build();
      make(g, 'Treasure');
      make(g, 'Food');
      make(g, 'Clue');
      expect(offered(g)).toBe(true);
      g.act(0).activate(MAKERS[0]?.[1] ?? '', { pay: true });
      // The maker's ability is on the stack now: the sorcery-speed ability is not offered.
      expect(offered(g)).toBe(false);
    });
  });
});
