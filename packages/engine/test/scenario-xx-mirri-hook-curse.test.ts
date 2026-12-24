// CR 508.1c, 509.1b, 509.1c (restrictions and requirements on the declarations of attackers and blockers), 508.6 (a player "attacking [a player]"),
// 611.2a (the effects of resolving abilities last as long as they say) and 604.2 (a static ability while the permanent has it). Cards are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import type { Ability, Effect } from '../src/ast/types';
import { singleFace } from '../src/cards/fixtures/helpers';
import type { DeclareBlockersDecision } from '../src/index';
import { getLegalActions, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

const BEARS = 'Grizzly Bears';
const WALKER = 'SYNTHETIC Vanilla Planeswalker';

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

const attacks = (effect: Effect): Ability => ({
  kind: 'triggered',
  trigger: { kind: 'attacks', what: { kind: 'this' } },
  effect,
});

const DUELIST = creature('SYNTHETIC Blocker Limiter', [
  attacks({
    kind: 'limitBlockers',
    players: { kind: 'eachOpponent' },
    max: 1,
    duration: 'thisCombat',
  }),
]);
const TAPPED_GUARD = creature('SYNTHETIC Tapped Guard', [
  {
    kind: 'static',
    condition: { kind: 'thisMatches', filter: { tapped: true } },
    static: { kind: 'combatCreatureLimit', what: 'attack', max: 1, against: 'you' },
  },
]);
const HOOK: Ability = {
  kind: 'triggered',
  trigger: { kind: 'attacks', what: { kind: 'this' } },
  targets: [{ id: 't', what: { kind: 'object', filter: { types: ['creature'] } } }],
  effect: {
    kind: 'may',
    effect: {
      kind: 'requireBlockOf',
      objects: { kind: 'target', id: 't' },
      attacker: { kind: 'triggerSubject' },
      duration: 'untilEndOfTurn',
    },
  },
};
const HOOKER = creature('SYNTHETIC Hook Bearer', [HOOK]);
const FLYING_HOOKER = creature('SYNTHETIC Flying Hook Bearer', [
  HOOK,
  { kind: 'keyword', keyword: { kind: 'flying' } },
]);
const CURSE = singleFace({
  name: 'SYNTHETIC Curse of Sharing',
  manaCost: ['2', 'W'],
  types: ['enchantment'],
  subtypes: ['Aura', 'Curse'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText: 'SYNTHETIC',
  abilities: [
    { kind: 'keyword', keyword: { kind: 'enchant', filter: {}, player: true } },
    {
      kind: 'triggered',
      trigger: { kind: 'attackBatch', who: 'any', atLeast: 1, attackedEnchantedPlayer: true },
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'gainLife', player: { kind: 'you' }, amount: 2 },
          { kind: 'gainLife', player: { kind: 'opponentsAttackingTriggerPlayer' }, amount: 2 },
        ],
      },
    },
  ],
});

const KILL = singleFace({
  name: 'SYNTHETIC Free Kill',
  manaCost: ['0'],
  types: ['instant'],
  colors: [],
  colorIdentity: [],
  oracleText: 'SYNTHETIC',
  spell: {
    targets: [{ id: 't', what: { kind: 'object', filter: { types: ['creature'] } } }],
    effect: { kind: 'destroy', objects: { kind: 'target', id: 't' } },
  },
});

const DEFS = [DUELIST, TAPPED_GUARD, HOOKER, FLYING_HOOKER, CURSE, KILL];
const name = (c: (typeof DEFS)[number]) => c.faces[0]?.name ?? '';

function withDefs(seats = 2) {
  const b = scenario({ seats });
  for (const c of DEFS) b.define(c);
  return b;
}

const decisionOf = (g: ScenarioGame): DeclareBlockersDecision => {
  const d = g.state.pending;
  if (d?.kind !== 'declareBlockers') throw new Error('expected declareBlockers');
  return d;
};

describe('the cards are valid', () => {
  test.each(DEFS)('%#', (card) => {
    expect(validateCard(card)).toEqual([]);
  });
});

describe('"each opponent can\'t block with more than one creature this combat" (CR 509.1b)', () => {
  function game() {
    const b = withDefs(3);
    b.seat(0).battlefield(name(DUELIST), { label: 'duelist' }).battlefield(BEARS, { label: 'a1' });
    for (const seat of [1, 2] as const) {
      b.seat(seat)
        .battlefield(BEARS, { label: `d${seat}a` })
        .battlefield(BEARS, { label: `d${seat}b` });
    }
    const g = b.at('precombatMain', { active: 0 }).build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([
      { attacker: 'duelist', target: { player: 1 } },
      { attacker: 'a1', target: { player: 2 } },
    ]);
    g.passAll();
    g.advanceTo('declareBlockers');
    return g;
  }

  test('each opponent may block with one creature only, each for themselves (three seats)', () => {
    const g = game();
    expect(decisionOf(g).maxBlockers).toBe(1);
    expect(
      g.act(1).try.declareBlockers([
        { blocker: 'd1a', attacker: 'duelist' },
        { blocker: 'd1b', attacker: 'duelist' },
      ]).ok,
    ).toBe(false);
    g.act(1).declareBlockers([{ blocker: 'd1a', attacker: 'duelist' }]);
    expect(decisionOf(g).maxBlockers).toBe(1);
    expect(
      g.act(2).try.declareBlockers([
        { blocker: 'd2a', attacker: 'a1' },
        { blocker: 'd2b', attacker: 'a1' },
      ]).ok,
    ).toBe(false);
    g.act(2).declareBlockers([{ blocker: 'd2b', attacker: 'a1' }]);
    g.expect.invariants();
  });

  test('it ends with the combat', () => {
    const g = game();
    g.act(1).declareBlockers([]);
    g.act(2).declareBlockers([]);
    g.advanceTo('postcombatMain');
    expect(g.state.continuousEffects.some((e) => e.change.kind === 'blockerLimit')).toBe(false);
  });
});

describe('"no more than one creature can attack you each combat" while tapped (CR 508.1c, 604.2)', () => {
  function game(tapped: boolean) {
    const b = withDefs(3);
    b.seat(0).battlefield(BEARS, { label: 'a0' }).battlefield(BEARS, { label: 'a1' });
    b.seat(1)
      .battlefield(name(TAPPED_GUARD), { label: 'guard', tapped })
      .battlefield(WALKER, { label: 'walker' });
    b.seat(2);
    const g = b.at('precombatMain', { active: 0 }).build();
    g.advanceTo('declareAttackers', { attack: false });
    return g;
  }
  const both = (target: { player: 1 | 2 }) => [
    { attacker: 'a0', target },
    { attacker: 'a1', target },
  ];

  test('tapped: one creature only attacks its controller', () => {
    const g = game(true);
    expect(g.act(0).try.declareAttackers(both({ player: 1 })).ok).toBe(false);
    const legal = getLegalActions(g.state, 0).filter((a) => a.kind === 'declareAttackers');
    for (const a of legal) {
      if (a.kind !== 'declareAttackers') continue;
      const atGuard = a.attacks.filter((x) => x.target.kind === 'player' && x.target.seat === 1);
      expect(atGuard.length).toBeLessThanOrEqual(1);
    }
    g.act(0).declareAttackers([
      { attacker: 'a0', target: { player: 1 } },
      { attacker: 'a1', target: { player: 2 } },
    ]);
    g.expect.invariants();
  });

  test('tapped: another player is not protected, and neither are planeswalkers (Mirri 2023 ruling)', () => {
    expect(
      game(true)
        .act(0)
        .try.declareAttackers(both({ player: 2 })).ok,
    ).toBe(true);
    expect(
      game(true)
        .act(0)
        .try.declareAttackers([
          { attacker: 'a0', target: 'walker' },
          { attacker: 'a1', target: 'walker' },
        ]).ok,
    ).toBe(true);
  });

  test('untapped: no limit', () => {
    expect(
      game(false)
        .act(0)
        .try.declareAttackers(both({ player: 1 })).ok,
    ).toBe(true);
  });
});

describe('"you may have target creature block it this turn if able" (CR 509.1c, 608.2d)', () => {
  function game(hooker: string, accept: boolean, others = false, extra?: string) {
    const b = withDefs();
    b.seat(0).battlefield(hooker, { label: 'hooker' });
    if (others) b.battlefield(BEARS, { label: 'other' });
    b.seat(1).battlefield(BEARS, { label: 'd0' }).battlefield(BEARS, { label: 'd1' });
    if (extra !== undefined) b.battlefield(extra, { label: 'flier' });
    const g = b.at('precombatMain', { active: 0 }).build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([
      { attacker: 'hooker', target: { player: 1 } },
      ...(others ? [{ attacker: 'other', target: { player: 1 } } as const] : []),
    ]);
    g.act(0).chooseTargets('d0');
    g.passAll();
    if (accept) g.act(0).accept();
    else g.act(0).decline();
    g.advanceTo('declareBlockers');
    return g;
  }

  test('the targeted creature must block the hooked attacker, not another, and others are free', () => {
    const g = game(name(HOOKER), true, true);
    expect(
      decisionOf(g).candidates.find((c) => c.blocker === g.id('d0'))?.mustBlockAttackers,
    ).toEqual([g.id('hooker')]);
    expect(g.act(1).try.declareBlockers([]).ok).toBe(false);
    expect(g.act(1).try.declareBlockers([{ blocker: 'd0', attacker: 'other' }]).ok).toBe(false);
    expect(g.act(1).try.declareBlockers([{ blocker: 'd1', attacker: 'hooker' }]).ok).toBe(false);
    const legal = getLegalActions(g.state, 1).filter((a) => a.kind === 'declareBlockers');
    expect(legal).toEqual([
      { kind: 'declareBlockers', blocks: [{ blocker: g.id('d0'), attacker: g.id('hooker') }] },
    ]);
    g.act(1).declareBlockers([
      { blocker: 'd0', attacker: 'hooker' },
      { blocker: 'd1', attacker: 'other' },
    ]);
    g.expect.invariants();
  });

  test('declined: nothing is required', () => {
    expect(game(name(HOOKER), false).act(1).try.declareBlockers([]).ok).toBe(true);
  });

  test('a creature that cannot block it (no flying) is not required (2009 ruling)', () => {
    // A Healer's Hawk (flying) is there too, so that blockers are asked for at all; the targeted Bears cannot block the flier.
    const g = game(name(FLYING_HOOKER), true, false, "Healer's Hawk");
    expect(g.act(1).try.declareBlockers([]).ok).toBe(true);
  });
});

describe('a Curse whose attackers gain too (CR 508.6)', () => {
  function game() {
    const b = withDefs(3);
    b.seat(0).battlefield(BEARS, { label: 'a0' }).hand(name(KILL)).library('Island', { count: 4 });
    b.seat(1).library('Island', { count: 4 });
    b.seat(2).hand(name(CURSE)).battlefield('Plains', { count: 3 }).library('Island', { count: 4 });
    const g = b.at('precombatMain', { active: 2 }).build();
    g.act(2).cast(name(CURSE), { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.advanceTo('declareAttackers', { turn: 'next', attack: false });
    g.act(0).declareAttackers([{ attacker: 'a0', target: { player: 1 } }]);
    return g;
  }
  const life = (g: ScenarioGame) => g.state.seats.map((s) => s.life);

  test('the controller and the attacking opponent gain 2 each (three seats)', () => {
    const g = game();
    const before = life(g);
    g.passAll();
    expect(life(g)).toEqual([(before[0] ?? 0) + 2, before[1], (before[2] ?? 0) + 2]);
  });

  test('if no creature attacks the enchanted player as it resolves, only the controller gains', () => {
    const g = game();
    const before = life(g);
    g.act(0).cast(name(KILL), { targets: [{ name: BEARS, seat: 0 }], pay: true });
    g.passAll();
    g.passAll();
    expect(life(g)).toEqual([before[0], before[1], (before[2] ?? 0) + 2]);
  });
});
