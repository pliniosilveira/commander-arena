// CR 509.1c: "All creatures able to block this creature do so" is one requirement for each creature that can block it, obeyed as far as the maximum number of requirements allows.
// Cards are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import type { Ability } from '../src/ast/types';
import { singleFace } from '../src/cards/fixtures/helpers';
import type { DeclareBlockersDecision } from '../src/index';
import { getLegalActions, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

const BEARS = 'Grizzly Bears';
const LURE_ABILITY: Ability = {
  kind: 'static',
  static: { kind: 'restriction', subject: { kind: 'this' }, restriction: 'mustBeBlockedByAll' },
};
const MUST_BE_BLOCKED: Ability = {
  kind: 'static',
  static: { kind: 'restriction', subject: { kind: 'this' }, restriction: 'mustBeBlocked' },
};
const MUST_BLOCK: Ability = {
  kind: 'static',
  static: { kind: 'restriction', subject: { kind: 'this' }, restriction: 'mustBlock' },
};

function creature(name: string, abilities: Ability[]) {
  return singleFace({
    name,
    manaCost: ['2', 'G'],
    types: ['creature'],
    colors: ['G'],
    colorIdentity: ['G'],
    power: 2,
    toughness: 2,
    oracleText: 'SYNTHETIC',
    abilities,
  });
}
const LURE = creature('SYNTHETIC Lure Beast', [LURE_ABILITY]);
const LURE_TWO = creature('SYNTHETIC Lure Beast Two', [LURE_ABILITY]);
const FLYING_LURE = creature('SYNTHETIC Flying Lure', [
  LURE_ABILITY,
  { kind: 'keyword', keyword: { kind: 'flying' } },
]);
const MENACE_LURE = creature('SYNTHETIC Menace Lure', [
  LURE_ABILITY,
  { kind: 'keyword', keyword: { kind: 'menace' } },
]);
const MUST_BE_BLOCKED_BEAST = creature('SYNTHETIC Must Be Blocked Beast', [MUST_BE_BLOCKED]);
const MUST_BLOCK_BEAST = creature('SYNTHETIC Must Block Beast', [MUST_BLOCK]);

const decisionOf = (g: ScenarioGame): DeclareBlockersDecision => {
  const d = g.state.pending;
  if (d?.kind !== 'declareBlockers') throw new Error('expected declareBlockers');
  return d;
};

/** Seat 0 attacks seat 1 with `attackers`; seat 1 controls `defenders`, each labelled by its position (`d0`, `d1`, ...). */
function combat(
  attackers: readonly string[],
  defenders: readonly (string | { name: string; tapped: true })[],
): ScenarioGame {
  const b = scenario()
    .define(LURE)
    .define(LURE_TWO)
    .define(FLYING_LURE)
    .define(MENACE_LURE)
    .define(MUST_BE_BLOCKED_BEAST)
    .define(MUST_BLOCK_BEAST)
    .seat(0);
  attackers.forEach((name, i) => {
    b.battlefield(name, { label: `a${i}` });
  });
  b.seat(1);
  defenders.forEach((d, i) => {
    if (typeof d === 'string') b.battlefield(d, { label: `d${i}` });
    else b.battlefield(d.name, { label: `d${i}`, tapped: true });
  });
  const g = b.at('precombatMain', { active: 0 }).build();
  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).declareAttackers(
    attackers.map((_, i) => ({ attacker: `a${i}`, target: { player: 1 } })),
  );
  g.advanceTo('declareBlockers');
  return g;
}

type Blocks = readonly { blocker: string; attacker: string }[];
/** Whether the declaration is legal; a fresh game for each, since a legal one is applied. */
function legalDeclaration(
  attackers: readonly string[],
  defenders: readonly (string | { name: string; tapped: true })[],
  blocks: Blocks,
): boolean {
  return combat(attackers, defenders)
    .act(1)
    .try.declareBlockers([...blocks]).ok;
}

describe('the cards are valid', () => {
  test.each([LURE, FLYING_LURE, MENACE_LURE])('%#', (card) => {
    expect(validateCard(card)).toEqual([]);
  });
});

describe('all creatures able to block it do so (CR 509.1c)', () => {
  test('every creature that can block the lure must: fewer blockers is refused', () => {
    const g = combat([LURE.faces[0]?.name ?? ''], [BEARS, BEARS, BEARS]);
    expect(decisionOf(g).attackers[0]?.mustBeBlockedByAll).toBe(true);
    expect(g.act(1).try.declareBlockers([]).ok).toBe(false);
    expect(g.act(1).try.declareBlockers([{ blocker: 'd0', attacker: 'a0' }]).ok).toBe(false);
    expect(
      g.act(1).try.declareBlockers([
        { blocker: 'd0', attacker: 'a0' },
        { blocker: 'd1', attacker: 'a0' },
      ]).ok,
    ).toBe(false);
    // The legal actions offer the full declaration and no "no block".
    const legal = getLegalActions(g.state, 1).filter((a) => a.kind === 'declareBlockers');
    expect(legal).toEqual([
      {
        kind: 'declareBlockers',
        blocks: ['d0', 'd1', 'd2'].map((d) => ({ blocker: g.id(d), attacker: g.id('a0') })),
      },
    ]);
    g.act(1).declareBlockers(['d0', 'd1', 'd2'].map((blocker) => ({ blocker, attacker: 'a0' })));
    g.expect.invariants();
  });

  test('a tapped creature is not able to block, so it is not required', () => {
    const g = combat([LURE.faces[0]?.name ?? ''], [BEARS, { name: BEARS, tapped: true }]);
    expect(g.act(1).try.declareBlockers([]).ok).toBe(false);
    expect(g.act(1).try.declareBlockers([{ blocker: 'd0', attacker: 'a0' }]).ok).toBe(true);
  });

  test('a creature that cannot block a flying lure (no flying or reach) is not required', () => {
    const g = combat(
      [FLYING_LURE.faces[0]?.name ?? ''],
      [BEARS, 'SYNTHETIC Reach Spider', 'SYNTHETIC Flier 1/1'],
    );
    expect(g.act(1).try.declareBlockers([]).ok).toBe(false);
    expect(g.act(1).try.declareBlockers([{ blocker: 'd1', attacker: 'a0' }]).ok).toBe(false);
    expect(
      g.act(1).try.declareBlockers([
        { blocker: 'd1', attacker: 'a0' },
        { blocker: 'd2', attacker: 'a0' },
      ]).ok,
    ).toBe(true);
    expect(g.act(1).try.declareBlockers([{ blocker: 'd0', attacker: 'a0' }]).ok).toBe(false);
  });

  test('a creature that can block nothing else is held to the lure; the others stay free', () => {
    const g = combat([LURE.faces[0]?.name ?? '', BEARS], [BEARS, BEARS]);
    // Both defenders can block the lure, so both must (2 requirements); the other attacker is unblocked.
    expect(g.act(1).try.declareBlockers([{ blocker: 'd0', attacker: 'a1' }]).ok).toBe(false);
    expect(
      g.act(1).try.declareBlockers([
        { blocker: 'd0', attacker: 'a0' },
        { blocker: 'd1', attacker: 'a1' },
      ]).ok,
    ).toBe(false);
    expect(
      g.act(1).try.declareBlockers([
        { blocker: 'd0', attacker: 'a0' },
        { blocker: 'd1', attacker: 'a0' },
      ]).ok,
    ).toBe(true);
  });

  test('a lure with menace that only one creature can block sets nothing: no blocker is required, one blocker is refused (CR 702.111b)', () => {
    const g = combat([MENACE_LURE.faces[0]?.name ?? ''], [BEARS]);
    expect(g.act(1).try.declareBlockers([{ blocker: 'd0', attacker: 'a0' }]).ok).toBe(false);
    expect(g.act(1).try.declareBlockers([]).ok).toBe(true);
  });

  test('a lure with menace is blocked by every creature when two or more can', () => {
    const g = combat([MENACE_LURE.faces[0]?.name ?? ''], [BEARS, BEARS, BEARS]);
    expect(g.act(1).try.declareBlockers([]).ok).toBe(false);
    expect(
      g.act(1).try.declareBlockers([
        { blocker: 'd0', attacker: 'a0' },
        { blocker: 'd1', attacker: 'a0' },
      ]).ok,
    ).toBe(false);
    expect(
      g
        .act(1)
        .try.declareBlockers(['d0', 'd1', 'd2'].map((blocker) => ({ blocker, attacker: 'a0' }))).ok,
    ).toBe(true);
  });

  test('two lures: a creature can block only one, so any single block of a lure by each creature obeys the most', () => {
    const g = combat([LURE.faces[0]?.name ?? '', LURE_TWO.faces[0]?.name ?? ''], [BEARS, BEARS]);
    expect(g.act(1).try.declareBlockers([]).ok).toBe(false);
    expect(g.act(1).try.declareBlockers([{ blocker: 'd0', attacker: 'a0' }]).ok).toBe(false);
    const names = [LURE.faces[0]?.name ?? '', LURE_TWO.faces[0]?.name ?? ''];
    expect(
      legalDeclaration(
        names,
        [BEARS, BEARS],
        [
          { blocker: 'd0', attacker: 'a0' },
          { blocker: 'd1', attacker: 'a1' },
        ],
      ),
    ).toBe(true);
    expect(
      legalDeclaration(
        names,
        [BEARS, BEARS],
        [
          { blocker: 'd0', attacker: 'a1' },
          { blocker: 'd1', attacker: 'a1' },
        ],
      ),
    ).toBe(true);
  });

  test('with a must-be-blocked attacker the maximum number of requirements is kept (CR 509.1c)', () => {
    // Lure: 2 requirements (one per creature); must-be-blocked beast: 1. Two blockers can obey at most two of the three.
    const g = combat(
      [LURE.faces[0]?.name ?? '', MUST_BE_BLOCKED_BEAST.faces[0]?.name ?? ''],
      [BEARS, BEARS],
    );
    expect(g.act(1).try.declareBlockers([]).ok).toBe(false);
    expect(g.act(1).try.declareBlockers([{ blocker: 'd0', attacker: 'a0' }]).ok).toBe(false);
    const names = [LURE.faces[0]?.name ?? '', MUST_BE_BLOCKED_BEAST.faces[0]?.name ?? ''];
    expect(
      legalDeclaration(
        names,
        [BEARS, BEARS],
        [
          { blocker: 'd0', attacker: 'a0' },
          { blocker: 'd1', attacker: 'a0' },
        ],
      ),
    ).toBe(true);
    expect(
      legalDeclaration(
        names,
        [BEARS, BEARS],
        [
          { blocker: 'd0', attacker: 'a0' },
          { blocker: 'd1', attacker: 'a1' },
        ],
      ),
    ).toBe(true);
    // A declaration that ignores the lure for a creature that can block it obeys fewer: refused.
    expect(
      legalDeclaration(
        names,
        [BEARS, BEARS],
        [
          { blocker: 'd0', attacker: 'a1' },
          { blocker: 'd1', attacker: 'a1' },
        ],
      ),
    ).toBe(false);
  });

  test('a creature that must block and can block the lure obeys both with one block', () => {
    const g = combat(
      [LURE.faces[0]?.name ?? '', BEARS],
      [MUST_BLOCK_BEAST.faces[0]?.name ?? '', BEARS],
    );
    expect(g.act(1).try.declareBlockers([{ blocker: 'd0', attacker: 'a1' }]).ok).toBe(false);
    expect(
      g.act(1).try.declareBlockers([
        { blocker: 'd0', attacker: 'a0' },
        { blocker: 'd1', attacker: 'a0' },
      ]).ok,
    ).toBe(true);
  });

  test('with three seats only the defender the lure attacks is bound', () => {
    const b = scenario({ seats: 3 })
      .define(LURE)
      .seat(0)
      .battlefield(LURE.faces[0]?.name ?? '', { label: 'a0' })
      .battlefield(BEARS, { label: 'a1' })
      .seat(1)
      .battlefield(BEARS, { label: 'd0' })
      .battlefield(BEARS, { label: 'd1' })
      .seat(2)
      .battlefield(BEARS, { label: 'e0' })
      .battlefield(BEARS, { label: 'e1' });
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([
      { attacker: 'a0', target: { player: 1 } },
      { attacker: 'a1', target: { player: 2 } },
    ]);
    g.advanceTo('declareBlockers');
    expect(g.act(1).try.declareBlockers([{ blocker: 'd0', attacker: 'a0' }]).ok).toBe(false);
    g.act(1).declareBlockers([
      { blocker: 'd0', attacker: 'a0' },
      { blocker: 'd1', attacker: 'a0' },
    ]);
    // Seat 2 is not attacked by the lure: no requirement.
    g.act(2).declareBlockers([]);
    g.expect.invariants();
  });
});

// Noble Quarry (CR 702.103b and 702.103f Bestow, 303.4b Enchantments): "All creatures able to block this creature or enchanted creature do so." The subject is the permanent itself and the creature
// it enchants (`attached` with `andThis`): as an Aura it is not a creature and does not attack, so its host is the lure; unattached it is the creature and the lure itself.
describe('"~ or enchanted creature": the permanent and its host (CR 509.1c, 303.4b)', () => {
  const SELF_AND_ENCHANTED: Ability = {
    kind: 'static',
    static: {
      kind: 'restriction',
      subject: { kind: 'attached', types: ['creature'], andThis: true },
      restriction: 'mustBeBlockedByAll',
    },
  };
  const LURE_AURA = singleFace({
    name: 'SYNTHETIC Lure Aura',
    manaCost: ['G'],
    types: ['enchantment'],
    subtypes: ['Aura'],
    colors: ['G'],
    colorIdentity: ['G'],
    oracleText: 'SYNTHETIC',
    abilities: [
      { kind: 'keyword', keyword: { kind: 'enchant', filter: { types: ['creature'] } } },
      SELF_AND_ENCHANTED,
    ],
  });
  const LURE_ENCHANTMENT_CREATURE = singleFace({
    name: 'SYNTHETIC Lure Enchantment Creature',
    manaCost: ['G'],
    types: ['enchantment', 'creature'],
    colors: ['G'],
    colorIdentity: ['G'],
    power: 1,
    toughness: 1,
    oracleText: 'SYNTHETIC',
    alternativeCosts: [{ kind: 'bestow', cost: [{ kind: 'mana', symbols: ['G'] }] }],
    abilities: [SELF_AND_ENCHANTED],
  });

  function attack(withAura: boolean): ScenarioGame {
    const b = scenario().define(LURE_AURA).define(LURE_ENCHANTMENT_CREATURE).seat(0);
    if (withAura) {
      b.battlefield(BEARS, { label: 'a0' });
      b.battlefield(LURE_AURA.faces[0]?.name ?? '', { attachedTo: 'a0' });
    } else b.battlefield(LURE_ENCHANTMENT_CREATURE.faces[0]?.name ?? '', { label: 'a0' });
    b.seat(1).battlefield(BEARS, { label: 'd0' }).battlefield(BEARS, { label: 'd1' });
    const g = b.at('precombatMain', { active: 0 }).build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'a0', target: { player: 1 } }]);
    g.advanceTo('declareBlockers');
    return g;
  }

  test('the cards are valid', () => {
    expect(validateCard(LURE_AURA)).toEqual([]);
    expect(validateCard(LURE_ENCHANTMENT_CREATURE)).toEqual([]);
  });

  test('the creature it enchants must be blocked by every creature able to', () => {
    const g = attack(true);
    expect(decisionOf(g).attackers[0]?.mustBeBlockedByAll).toBe(true);
    expect(g.act(1).try.declareBlockers([{ blocker: 'd0', attacker: 'a0' }]).ok).toBe(false);
    g.act(1).declareBlockers(['d0', 'd1'].map((blocker) => ({ blocker, attacker: 'a0' })));
    g.expect.invariants();
  });

  test('unattached, the permanent itself must be blocked by every creature able to', () => {
    const g = attack(false);
    expect(decisionOf(g).attackers[0]?.mustBeBlockedByAll).toBe(true);
    expect(g.act(1).try.declareBlockers([]).ok).toBe(false);
    g.act(1).declareBlockers(['d0', 'd1'].map((blocker) => ({ blocker, attacker: 'a0' })));
  });

  test('another creature of its controller is not a lure', () => {
    const b = scenario().define(LURE_ENCHANTMENT_CREATURE).seat(0);
    b.battlefield(LURE_ENCHANTMENT_CREATURE.faces[0]?.name ?? '');
    b.battlefield(BEARS, { label: 'a0' });
    b.seat(1).battlefield(BEARS, { label: 'd0' });
    const g = b.at('precombatMain', { active: 0 }).build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'a0', target: { player: 1 } }]);
    g.advanceTo('declareBlockers');
    expect(decisionOf(g).attackers[0]?.mustBeBlockedByAll).toBeUndefined();
    expect(g.act(1).try.declareBlockers([]).ok).toBe(true);
  });
});
