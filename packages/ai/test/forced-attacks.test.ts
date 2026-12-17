// The declare attackers decision when another player is in it (CR 508.1; Master Warcraft, `controlAttacks`): the agent asked in the first stage is the one who cast the spell, and it
// chooses which creatures of the active player attack; in the second stage the active player says what each chosen creature attacks (2008 ruling). Run against real engine states built
// with the scenario DSL: a SYNTHETIC Master Warcraft is cast, so the engine itself asks both stages, and every answer is applied with `applyAction`. SYNTHETIC cards from the
// engine fixtures, and the spell, defined here.
import {
  type Ability,
  type Action,
  type AttackTarget,
  applyAction,
  type CardDefinition,
  type DeclareAttackersDecision,
  type GameState,
  getView,
  type SeatId,
} from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { rankOpponents } from '../src/attack-targets';
import {
  chooseAttackersForPlayer,
  chooseChosenAttackTargets,
  chooseForcedAttack,
} from '../src/forced-attacks';
import {
  type Agent,
  CasualAgent,
  GreedyAgent,
  HeuristicAgent,
  PlannedAgent,
  RandomLegalAgent,
} from '../src/index';
import { CTX } from './helpers';
import { FakeAdvisor, plan, planned, step } from './planned-helpers';

const WARCRAFT = 'SYNTHETIC Master Warcraft';
const BIG = 'SYNTHETIC Vanilla 5/5';
const BEARS = 'Grizzly Bears';
const WALL = 'Wall of Stone';
const BERSERKER = 'SYNTHETIC Berserker'; // attacks each combat if able
const WALKER = 'SYNTHETIC Vanilla Planeswalker';
const TOLL = 'SYNTHETIC Tax Toll'; // creatures can't attack you unless their controller pays {1} for each

const warcraft: CardDefinition = {
  oracleId: null,
  name: WARCRAFT,
  layout: 'normal',
  faces: [
    {
      name: WARCRAFT,
      manaCost: ['2', 'R', 'R'],
      supertypes: [],
      types: ['instant'],
      subtypes: [],
      colors: ['R'],
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      oracleText: 'SYNTHETIC test card',
      abilities: [
        {
          kind: 'static',
          static: { kind: 'cantCastThis' },
          condition: { kind: 'not', term: { kind: 'beforeAttackers' } },
        } as Ability,
      ],
      spell: {
        effect: {
          kind: 'sequence',
          effects: [{ kind: 'controlAttacks' }, { kind: 'controlBlocks' }],
        },
      },
    },
  ],
  colorIdentity: ['R'],
  support: 'supported',
};

interface Table {
  readonly seats?: 2 | 3;
  /** The battlefield of each seat besides its Mountains (a label after a `:`). */
  readonly board: Readonly<Record<number, readonly string[]>>;
  readonly caster?: SeatId;
  readonly life?: Readonly<Record<number, number>>;
  readonly lands?: Readonly<Record<number, number>>;
}

/** The decision after seat `caster` cast the spell in the beginning of combat of seat 0: the first stage, asked of the caster. */
function cast(o: Table): ScenarioGame {
  const seats = o.seats ?? 2;
  const caster = o.caster ?? 1;
  let b = scenario({ seats }).define(warcraft);
  for (let seat = 0; seat < seats; seat += 1) {
    b = b.seat(seat as 0 | 1 | 2);
    if (o.life?.[seat] !== undefined) b = b.life(o.life[seat] ?? 20);
    b = b
      .library('Plains', { count: 10 })
      .hand(...(seat === caster ? [WARCRAFT] : []))
      .battlefield('Mountain', { count: o.lands?.[seat] ?? 4 });
    for (const spec of o.board[seat] ?? []) {
      const [name = '', label] = spec.split(':');
      b = label === undefined ? b.battlefield(name) : b.battlefield(name, { label });
    }
  }
  const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
  g.advanceTo('beginningOfCombat');
  for (let i = 0; i < 12; i += 1) {
    const d = g.state.pending;
    if (d?.kind !== 'priority' || d.seat === caster) break;
    g.pass(d.seat);
  }
  g.act(caster).cast(WARCRAFT, { pay: true });
  g.passAll();
  g.passAll();
  return g;
}

function attackDecision(state: GameState): DeclareAttackersDecision {
  const d = state.pending;
  if (d?.kind !== 'declareAttackers') throw new Error(`pending is ${d?.kind}`);
  return d;
}

const AGENTS: readonly (readonly [string, () => Agent])[] = [
  ['CasualAgent', () => new CasualAgent({ seed: 1 })],
  ['GreedyAgent', () => new GreedyAgent({ seed: 1 })],
  ['HeuristicAgent', () => new HeuristicAgent({ seed: 1 })],
  ['RandomLegalAgent', () => new RandomLegalAgent({ seed: 5 })],
];

/** The agent's answer to the decision pending in `state`, and whether the engine accepts it. */
async function answer(make: () => Agent, state: GameState) {
  const d = attackDecision(state);
  const action = await make().decide(getView(state, d.seat), d, CTX);
  const applied = applyAction(state, d.seat, action);
  return { action, applied, d };
}

const attacksOf = (action: Action) => {
  if (action.kind !== 'declareAttackers') throw new Error(`answered ${action.kind}`);
  return action.attacks;
};

const player = (seat: SeatId): AttackTarget => ({ kind: 'player', seat });

describe('first stage: the caster chooses the attackers of the active player', () => {
  test('the engine asks the caster, about the active player’s creatures', () => {
    const g = cast({ board: { 0: [BEARS, BEARS], 1: [BIG] } });
    const d = attackDecision(g.state);
    expect([d.seat, d.attackingPlayer, d.chosenBy]).toEqual([1, 0, undefined]);
    expect(d.candidates).toHaveLength(2);
  });

  for (const [name, make] of AGENTS) {
    test(`${name}: the engine accepts the answer (2 seats)`, async () => {
      for (const board of [
        { 0: [BEARS, BEARS], 1: [BIG] },
        { 0: [BEARS, BEARS], 1: [WALL] },
        { 0: [BEARS, `${BERSERKER}:b`], 1: [WALL] },
        { 0: [BEARS, `${BERSERKER}:b`], 1: [BIG] },
        { 0: [BEARS], 1: [] },
      ]) {
        const g = cast({ board });
        const { applied } = await answer(make, g.state);
        expect(applied.ok, JSON.stringify(board)).toBe(true);
      }
    });

    test(`${name}: the engine accepts the answer at 3 seats`, async () => {
      const g = cast({
        seats: 3,
        caster: 2,
        board: { 0: [BEARS, BEARS, `${BERSERKER}:b`], 1: [WALL], 2: [BIG] },
      });
      const { applied } = await answer(make, g.state);
      expect(applied.ok).toBe(true);
    });
  }

  test('a creature the caster’s blocker kills without dying is sent, aimed at the caster', async () => {
    const g = cast({ board: { 0: [BEARS, BEARS], 1: [BIG] } });
    const d = attackDecision(g.state);
    for (const [name, make] of AGENTS.slice(0, 3)) {
      const action = await make().decide(getView(g.state, 1), d, CTX);
      expect(attacksOf(action), name).toHaveLength(2);
      for (const a of attacksOf(action)) expect(a.target).toEqual(player(1));
    }
  });

  test('a creature nothing of the caster kills stays home; a required one attacks anyway', async () => {
    const wall = cast({ board: { 0: [BEARS, BEARS], 1: [WALL] } });
    const required = cast({ board: { 0: [BEARS, `${BERSERKER}:b`], 1: [WALL] } });
    for (const [name, make] of AGENTS.slice(0, 3)) {
      expect(
        attacksOf(await make().decide(getView(wall.state, 1), attackDecision(wall.state), CTX)),
        name,
      ).toEqual([]);
      const d = attackDecision(required.state);
      const action = await make().decide(getView(required.state, 1), d, CTX);
      expect(
        attacksOf(action).map((a) => a.attacker),
        name,
      ).toEqual([required.id('b')]);
    }
  });

  test('a required creature is aimed away from the caster when it can be', () => {
    const g = cast({ seats: 3, caster: 2, board: { 0: [`${BERSERKER}:b`], 1: [WALL], 2: [WALL] } });
    const d = attackDecision(g.state);
    const [a] = attacksOf(chooseAttackersForPlayer(getView(g.state, 2), d));
    expect(a?.target).toEqual(player(1));
  });

  test('the attack tax: the declaration is cut to what the active player can pay for', async () => {
    const g = cast({ board: { 0: [BEARS, BEARS], 1: [BIG, TOLL] }, lands: { 0: 1, 1: 4 } });
    const d = attackDecision(g.state);
    expect(d.attackCosts?.[0]?.affordable).toBe(1);
    for (const [name, make] of AGENTS) {
      const { action, applied } = await answer(make, g.state);
      expect(applied.ok, name).toBe(true);
      expect(attacksOf(action).length, name).toBeLessThanOrEqual(1);
    }
  });
});

describe('second stage: the active player aims the chosen creatures', () => {
  /** The state after the caster declared both creatures at the planeswalker of the two-seat table. */
  function second(extra: { toll?: boolean; lands?: Table['lands'] } = {}): { state: GameState } {
    const g = cast({
      board: {
        0: [`${BEARS}:a`, `${BEARS}:b`],
        1: [WALKER, ...(extra.toll === true ? [TOLL] : [])],
      },
      ...(extra.lands === undefined ? {} : { lands: extra.lands }),
    });
    const atWalker = ['a', 'b'].map((label) => ({
      attacker: g.id(label),
      target: { kind: 'permanent' as const, object: g.id(WALKER) },
    }));
    const declared = applyAction(g.state, 1, { kind: 'declareAttackers', attacks: atWalker });
    if (!declared.ok) throw new Error(declared.error);
    return { state: declared.state };
  }

  test('the engine asks the active player, with the group fixed', () => {
    const d = attackDecision(second().state);
    expect([d.seat, d.chosenBy, d.attackingPlayer]).toEqual([0, 1, undefined]);
    expect(d.chosenAttacks).toHaveLength(2);
  });

  for (const [name, make] of AGENTS) {
    test(`${name}: every chosen creature attacks, and the engine accepts the answer`, async () => {
      const g = second();
      const { action, applied, d } = await answer(make, g.state);
      expect(applied.ok).toBe(true);
      expect(
        attacksOf(action)
          .map((a) => a.attacker)
          .sort(),
      ).toEqual(d.candidates.map((c) => c.attacker).sort());
    });
  }

  test('the agents aim at the opposing player, not the planeswalker', async () => {
    const g = second();
    const d = attackDecision(g.state);
    for (const [name, make] of AGENTS.slice(0, 3)) {
      const action = await make().decide(getView(g.state, 0), d, CTX);
      for (const a of attacksOf(action)) expect(a.target, name).toEqual(player(1));
    }
  });

  test('a tax that only fits one creature: the group is kept whole, the answer is a listed declaration', async () => {
    const g = second({ toll: true, lands: { 0: 1, 1: 4 } });
    const d = attackDecision(g.state);
    expect(d.attackCosts?.[0]?.affordable).toBe(1);
    for (const [name, make] of AGENTS) {
      const { action, applied } = await answer(make, g.state);
      expect(applied.ok, name).toBe(true);
      expect(attacksOf(action), name).toHaveLength(2);
    }
    // the wanted aim (both at the player) is too dear: one goes there, the other stays at the planeswalker
    const action = chooseChosenAttackTargets(getView(g.state, 0), d);
    const targets = attacksOf(action).map((a) => a.target.kind);
    expect(targets.sort()).toEqual(['permanent', 'player']);
  });

  test('3 seats: each creature goes at the opponent the agent ranks first', async () => {
    const g = cast({
      seats: 3,
      caster: 2,
      life: { 1: 5, 2: 20 },
      board: { 0: [`${BEARS}:a`, `${BEARS}:b`], 1: [WALL], 2: [BIG] },
    });
    const first = await answer(AGENTS[0]?.[1] ?? (() => new CasualAgent({ seed: 1 })), g.state);
    // seat 2 chose both creatures, aimed at itself; seat 1 and seat 2 are both targets, so seat 0 is asked
    expect(first.applied.ok).toBe(true);
    if (!first.applied.ok) return;
    const d = attackDecision(first.applied.state);
    expect([d.seat, d.chosenBy]).toEqual([0, 2]);
    const view = getView(first.applied.state, 0);
    const objects = d.candidates.map((c) => view.battlefield.find((o) => o.id === c.attacker));
    const top = rankOpponents(
      view,
      objects.filter((o) => o !== undefined),
    )[0];
    // Neither can be killed; seat 2, with the big creature, is the bigger threat (issue 624) though seat 1 has less life.
    expect(top).toBe(2);
    for (const [name, make] of AGENTS) {
      const { action, applied } = await answer(make, first.applied.state);
      expect(applied.ok, name).toBe(true);
      expect(attacksOf(action), name).toHaveLength(2);
      if (name !== 'RandomLegalAgent') {
        for (const a of attacksOf(action)) expect(a.target, name).toEqual(player(top ?? 2));
      }
    }
  });
});

describe('the dispatch and determinism', () => {
  test('an ordinary decision is not answered here', () => {
    const g = scenario()
      .seat(0)
      .battlefield(BEARS)
      .library('Island', { count: 4 })
      .seat(1)
      .library('Island', { count: 4 })
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    const d = attackDecision(g.state);
    expect(chooseForcedAttack(getView(g.state, 0), d)).toBeNull();
  });

  test('the same seed gives the same answers, and nothing of the game state changes', async () => {
    const g = cast({ board: { 0: [BEARS, BEARS, `${BERSERKER}:b`], 1: [BIG, WALKER] } });
    const before = JSON.stringify(g.state);
    for (const [name, make] of AGENTS) {
      const one = await answer(make, g.state);
      const two = await answer(make, g.state);
      expect(one.action, name).toEqual(two.action);
      if (!one.applied.ok) throw new Error(one.applied.error);
      const second = await answer(make, one.applied.state);
      const again = await answer(make, one.applied.state);
      expect(second.action, name).toEqual(again.action);
      expect(second.applied.ok, name).toBe(true);
    }
    expect(JSON.stringify(g.state)).toBe(before);
  });

  test('a different RandomLegalAgent seed is still accepted', async () => {
    const g = cast({ board: { 0: [BEARS, BEARS], 1: [BIG, WALKER] } });
    for (let seed = 0; seed < 6; seed += 1) {
      const { applied } = await answer(() => new RandomLegalAgent({ seed }), g.state);
      expect(applied.ok).toBe(true);
    }
  });
});

describe('PlannedAgent', () => {
  test('makes no plan for either stage, and does not read the decision as its own winning attack', async () => {
    const g = cast({ board: { 0: [BEARS, BEARS], 1: [BIG, WALKER] }, life: { 0: 20, 1: 2 } });
    const advisor = new FakeAdvisor([planned(plan({ steps: [step({ action: 'attack' })] }))]);
    const agent = new PlannedAgent({ executor: new HeuristicAgent({ seed: 1 }), advisor });
    const d = attackDecision(g.state);
    const action = await agent.decide(getView(g.state, 1), d, CTX);
    expect(action).toEqual(
      await new HeuristicAgent({ seed: 1 }).decide(getView(g.state, 1), d, CTX),
    );
    const declared = applyAction(g.state, 1, action);
    expect(declared.ok).toBe(true);
    if (!declared.ok) return;
    const next = attackDecision(declared.state);
    expect(next.chosenBy).toBe(1);
    const reply = await agent.decide(getView(declared.state, 0), next, CTX);
    expect(applyAction(declared.state, 0, reply).ok).toBe(true);
    expect(advisor.plans).toHaveLength(0);
    expect(agent.drainNotes().some((n) => n.kind === 'win')).toBe(false);
  });
});
