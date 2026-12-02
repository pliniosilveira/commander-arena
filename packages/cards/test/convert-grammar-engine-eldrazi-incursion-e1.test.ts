// The Eldrazi Incursion deck (issue 115), group E1: statics, choices and keyword grants. REAL cards of the golden corpus read through the grammar only (no override),
// defined in an engine scenario and played through applyAction on three and four seats: Eldritch Immunity ("Target creature you control gains protection from each color until
// end of turn", with overload, CR 702.16a, 105.1, 702.96a) and Endbringer ("{C}, {T}: Target creature can't attack or block this turn", CR 508.1a, 509.1a, 611.2a).
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const real = (name: string) => {
  const golden = cards.find((c) => c.name === name);
  if (golden === undefined) throw new Error(`${name} is not in the golden corpus`);
  return { golden, card: importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES) };
};

const IMMUNITY = real('Eldritch Immunity');
const ENDBRINGER = real('Endbringer');
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains'] as const;
const BEARS = 'Grizzly Bears';
const BOLT = 'Lightning Bolt';

describe('the cards read', () => {
  test.each([IMMUNITY, ENDBRINGER])(
    '$golden.name: supported, nothing left unparsed, validateCard is clean',
    ({ card }) => {
      expect(card.support.status).toBe('supported');
      expect(card.support.unparsed).toEqual([]);
      expect(validateCard(card.definition)).toEqual([]);
    },
  );

  test('Eldritch Immunity: protection from the five colors for one target creature you control, and overload', () => {
    const face = IMMUNITY.card.definition.faces[0];
    expect(face?.spell?.effect).toEqual({
      kind: 'grantKeyword',
      objects: { kind: 'target', id: 't1' },
      keyword: { kind: 'protection', from: 'color', colors: ['W', 'U', 'B', 'R', 'G'] },
      duration: 'untilEndOfTurn',
    });
    expect(face?.alternativeCosts).toEqual([
      { kind: 'overload', cost: [{ kind: 'mana', symbols: ['4', 'C'] }] },
    ]);
  });

  test('Endbringer: the two restrictions of one target for the turn, paid with {C} and {T}', () => {
    const restrict = ENDBRINGER.card.definition.faces[0]?.abilities[2];
    expect(restrict).toEqual({
      kind: 'activated',
      cost: [{ kind: 'mana', symbols: ['C'] }, { kind: 'tap' }],
      targets: [
        {
          id: 't1',
          what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
        },
      ],
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'restrict',
            objects: { kind: 'target', id: 't1' },
            restriction: 'cantAttack',
            duration: 'untilEndOfTurn',
          },
          {
            kind: 'restrict',
            objects: { kind: 'target', id: 't1' },
            restriction: 'cantBlock',
            duration: 'untilEndOfTurn',
          },
        ],
      },
    });
  });
});

describe('Endbringer (CR 508.1a, 509.1a, 611.2a, 502.3)', () => {
  const NAME = ENDBRINGER.golden.name;
  /** The ability "{C}, {T}: Target creature can't attack or block this turn." among its abilities. */
  const RESTRICT = 2;
  const table = (active: 0 | 1) =>
    scenario({ seats: 4 })
      .define(ENDBRINGER.card.definition)
      .seat(0)
      .library(...FILLER)
      .battlefield(NAME, 'Sol Ring', 'Raging Goblin')
      .seat(1)
      .library(...FILLER)
      .battlefield(BEARS)
      .seat(2)
      .library(...FILLER)
      .battlefield('Giant Spider')
      .seat(3)
      .library(...FILLER)
      .at('precombatMain', { active, turn: 3 })
      .build();
  /** On the turn of seat 1, the other players pass in turn order until seat 0 has priority (CR 117.3d). */
  const toSeatZero = (g: ReturnType<typeof table>) => {
    for (const seat of [1, 2, 3] as const) g.act(seat).pass();
  };

  test("on an opponent's turn the creature it names can't attack; it untaps in the next player's untap step", () => {
    const g = table(1);
    toSeatZero(g);
    g.act(0).activate(NAME, { ability: RESTRICT, targets: [BEARS], pay: true });
    g.passAll();
    g.expect.tapped(NAME, true);
    g.advanceTo('declareAttackers', { attack: false });
    // Its only creature can't attack, so the engine asks for no attackers at all.
    g.expect.canAttack(BEARS, false);
    // Its own static ability untaps it in the untap step of seat 2.
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.step('precombatMain', { active: 2 });
    g.expect.tapped(NAME, false);
  });

  test('without it, the same creature may attack (the control)', () => {
    const g = table(1);
    g.advanceTo('declareAttackers', { attack: false });
    g.expect.canAttack(BEARS, true);
  });

  test("on its controller's turn the creature it names can't block", () => {
    const g = table(0);
    g.act(0).activate(NAME, { ability: RESTRICT, targets: [BEARS], pay: true });
    g.passAll();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack('Raging Goblin', { player: 1 });
    g.advanceTo('combatDamage', { block: false });
    g.expect.combat({ unblocked: ['Raging Goblin'] });
  });

  test('without it, the same creature may block (the control)', () => {
    const g = table(0);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack('Raging Goblin', { player: 1 });
    g.advanceTo('declareBlockers', { block: false });
    g.act(1).declareBlockers([{ blocker: BEARS, attacker: 'Raging Goblin' }]);
    g.expect.combat({ blocked: ['Raging Goblin'] });
  });

  test('the ruling: activated after the creature was declared an attacker, it stays attacking', () => {
    const g = table(1);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(1).attack(BEARS, { player: 0 });
    toSeatZero(g);
    g.act(0).activate(NAME, { ability: RESTRICT, targets: [BEARS], pay: true });
    g.passAll();
    g.expect.combat({ attackers: [BEARS] });
  });
});

describe('Eldritch Immunity (CR 702.16a, 105.1, 702.96a)', () => {
  const NAME = IMMUNITY.golden.name;
  const table = () =>
    scenario({ seats: 4 })
      .define(IMMUNITY.card.definition)
      .seat(0)
      .library(...FILLER)
      .hand(NAME)
      .battlefield(BEARS, 'Serra Angel', 'Sol Ring', 'Plains', 'Plains', 'Plains')
      .seat(1)
      .library(...FILLER)
      .hand(BOLT)
      .battlefield('Mountain', BEARS)
      .seat(2)
      .library(...FILLER)
      .seat(3)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('the target gains protection from each color: a red spell of an opponent can no longer target it', () => {
    const g = table();
    g.act(0).cast(NAME, { targets: [{ name: BEARS, seat: 0 }], pay: true });
    g.passAll();
    g.expect.derived({ name: BEARS, seat: 0 }, { keywords: ['protection'] });
    g.expect.derived('Serra Angel', { keywords: ['flying', 'vigilance'] });
    g.act(0).pass();
    g.act(1).cast(BOLT);
    const pending = g.state.pending;
    if (pending?.kind !== 'targets') throw new Error('the Bolt asks for its target');
    const legal = JSON.stringify(pending.specs[0]?.legal);
    const id = (name: string, seat: 0 | 1) => g.find({ name, seat, zone: 'battlefield' })[0]?.id;
    expect(legal).not.toContain(`"${id(BEARS, 0)}"`);
    // The Angel and the opponent's own Bears were not the target: they can still be aimed at.
    expect(legal).toContain(`"${id('Serra Angel', 0)}"`);
    expect(legal).toContain(`"${id(BEARS, 1)}"`);
  });

  test('overloaded: each creature you control gains it, and no creature of an opponent', () => {
    const g = table();
    g.act(0).cast(NAME, { alternative: 'overload', pay: true });
    g.passAll();
    g.expect.derived({ name: BEARS, seat: 0 }, { keywords: ['protection'] });
    g.expect.derived('Serra Angel', { keywords: ['flying', 'vigilance', 'protection'] });
    g.expect.derived({ name: BEARS, seat: 1 }, { keywords: [] });
  });
});
