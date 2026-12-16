// "Cast this spell only before attackers are declared. You choose which creatures attack this turn. You choose which creatures block this turn and how those creatures block."
// (Master Warcraft): the timing (the condition `beforeAttackers`, true only ahead of the first declare attackers step of the turn), the effect `controlAttacks` (the player who
// controls the spell answers the declare attackers decision of the active player for the rest of the turn), the second stage in which the ACTIVE player says what each chosen creature
// attacks (2008 ruling), and `controlBlocks`, which already exists (Berserker's Frenzy).
// Pins: CR 508.1 (the active player declares attackers, an effect may put another player in that seat), CR 508.1a (who can attack), CR 508.1b (the player or planeswalker each attacks),
// CR 508.1c-d (restrictions and requirements still bind the declaration), CR 508.1g-h (exert, enlist and the cost to attack stay with the active player), CR 733 (a declaration taken back),
// CR 506.1 and 500.8 (combat phases), CR 509.1a (the blocks), CR 800.4a (a player who left).
// All cards are SYNTHETIC, defined here, or real fixtures (Grizzly Bears, Wall of Stone); the planeswalker, the attack tax and the exert creature are SYNTHETIC fixtures.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/ast/validate';
import type { CardDefinition } from '../src/cards/definition';
import { singleFace } from '../src/cards/fixtures/helpers';
import type { Action, PendingDecision, SeatId } from '../src/index';
import { applyAction, getLegalActions } from '../src/index';
import { evaluateCondition } from '../src/rules/conditions';
import type { StepId } from '../src/state/types';
import { type ScenarioGame, scenario } from '../src/testing/index';

const WARCRAFT = 'SYNTHETIC Master Warcraft';
const BEAR = 'Grizzly Bears';
const WALL = 'Wall of Stone'; // defender
const BERSERKER = 'SYNTHETIC Berserker'; // attacks each combat if able
const PLANESWALKER = 'SYNTHETIC Vanilla Planeswalker';
const TOLL = 'SYNTHETIC Tax Toll'; // creatures can't attack you unless their controller pays {1} for each
const AEGIS = 'SYNTHETIC Tax Aegis'; // the same, also for planeswalkers its controller controls
const GUARD = 'SYNTHETIC Exert Guard'; // may be exerted as it attacks
const SECOND_WIND = 'SYNTHETIC Second Wind'; // an additional combat phase, then an additional main phase

const warcraft: CardDefinition = singleFace({
  name: WARCRAFT,
  manaCost: ['2', 'R', 'R'],
  types: ['instant'],
  colors: ['R'],
  colorIdentity: ['R'],
  oracleText: 'SYNTHETIC test card',
  abilities: [
    {
      kind: 'static',
      static: { kind: 'cantCastThis' },
      condition: { kind: 'not', term: { kind: 'beforeAttackers' } },
    },
  ],
  spell: {
    effect: { kind: 'sequence', effects: [{ kind: 'controlAttacks' }, { kind: 'controlBlocks' }] },
  },
});

// "{T}: You gain 1 life. Activate only during your turn, before attackers are declared." (the shape of Loyal Retainers' restriction, which reads the same condition)
const RETAINER = 'SYNTHETIC Retainer Gate';
const retainer: CardDefinition = singleFace({
  name: RETAINER,
  manaCost: ['1'],
  types: ['artifact'],
  colors: [],
  colorIdentity: [],
  oracleText: 'SYNTHETIC test card',
  abilities: [
    {
      kind: 'activated',
      cost: [{ kind: 'tap' }],
      effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
      activateOnlyIf: {
        kind: 'and',
        terms: [{ kind: 'yourTurn' }, { kind: 'beforeAttackers' }],
      },
    },
  ],
});

type Spec = string | { readonly name: string; readonly label?: string; readonly fresh?: boolean };

interface Table {
  readonly seats?: 2 | 3 | 4;
  /** The battlefield of each seat besides the four Mountains every seat has. */
  readonly board?: Readonly<Record<number, readonly Spec[]>>;
  /** Who holds the spell (default: seat 1). */
  readonly caster?: SeatId;
  readonly hand?: Readonly<Record<number, readonly string[]>>;
  readonly lands?: number;
}

/** A table at the precombat main phase of seat 0's turn 3; every seat has lands, the caster has the spell. */
function table(o: Table = {}): ScenarioGame {
  const seats = o.seats ?? 2;
  const caster = o.caster ?? 1;
  let b = scenario({ seats }).define(warcraft).define(retainer);
  for (let seat = 0; seat < seats; seat += 1) {
    const hand = [...(o.hand?.[seat] ?? []), ...(seat === caster ? [WARCRAFT] : [])];
    b = b
      .seat(seat as 0 | 1 | 2 | 3)
      .library('Plains', { count: 10 })
      .hand(...hand)
      .battlefield('Mountain', { count: o.lands ?? 4 });
    for (const spec of o.board?.[seat] ?? []) {
      if (typeof spec === 'string') b = b.battlefield(spec);
      else
        b = b.battlefield(spec.name, {
          ...(spec.label === undefined ? {} : { label: spec.label }),
          ...(spec.fresh === true ? { fresh: true } : {}),
        });
    }
  }
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

/** Priority goes round until `seat` holds it. */
function toPriorityOf(g: ScenarioGame, seat: SeatId): void {
  for (let i = 0; i < 12; i += 1) {
    const d = g.state.pending;
    if (d?.kind !== 'priority' || d.seat === seat) return;
    g.pass(d.seat);
  }
  throw new Error('priority never reached the seat');
}

/** The caster casts the spell at the beginning of combat of the active player and it resolves; the next step, the declare attackers step, begins. */
function castAtBeginningOfCombat(g: ScenarioGame, caster: SeatId): void {
  g.advanceTo('beginningOfCombat');
  toPriorityOf(g, caster);
  g.act(caster).cast(WARCRAFT, { pay: true });
  g.passAll();
  g.passAll();
}

/** Whether the spell is on offer to `seat`, who holds priority; nothing is cast. */
const canCast = (g: ScenarioGame, seat: SeatId): boolean =>
  getLegalActions(g.state, seat).some((a) => a.kind === 'castSpell');

function attackDecision(g: ScenarioGame): Extract<PendingDecision, { kind: 'declareAttackers' }> {
  const d = g.state.pending;
  if (d?.kind !== 'declareAttackers') throw new Error(`pending is ${d?.kind}`);
  return d;
}

const attackerIds = (d: Extract<PendingDecision, { kind: 'declareAttackers' }>) =>
  d.candidates.map((c) => c.attacker);

/** The refusal a `try` reports, undefined when the action was accepted. */
const errorOf = (r: { readonly ok: boolean; readonly error?: string }) =>
  r.ok ? undefined : r.error;

const player = (seat: SeatId) => ({ kind: 'player' as const, seat });

describe('the card is valid', () => {
  test('validateCard', () => {
    expect(validateCard(warcraft)).toEqual([]);
  });
});

describe('"Cast this spell only before attackers are declared" (beforeAttackers, CR 508.1, 506.1, 500.8)', () => {
  test('allowed in the precombat main phase and the beginning of combat of the first combat', () => {
    const main = table({ caster: 0 });
    expect(main.act(0).try.cast(WARCRAFT).ok).toBe(true);
    const begin = table({ caster: 0 });
    begin.advanceTo('beginningOfCombat');
    expect(begin.act(0).try.cast(WARCRAFT).ok).toBe(true);
    // another player may cast it at the active player's beginning of combat
    const other = table({ caster: 1 });
    other.advanceTo('beginningOfCombat');
    toPriorityOf(other, 1);
    expect(other.act(1).try.cast(WARCRAFT).ok).toBe(true);
  });

  test.each(['declareAttackers', 'declareBlockers', 'postcombatMain', 'end'] as const)(
    'refused in %s',
    (step) => {
      const g = table({ caster: 0, board: { 0: [BEAR], 1: [BEAR] } });
      g.advanceTo('declareAttackers', { attack: false });
      g.act(0).attack(BEAR);
      if (step !== 'declareAttackers') g.advanceTo(step);
      if (step === 'declareBlockers' && g.state.pending?.kind === 'declareBlockers') {
        g.act(1).noBlocks();
      }
      expect(g.state.turn.step).toBe(step);
      expect(g.state.pending?.kind).toBe('priority');
      expect(g.act(0).try.cast(WARCRAFT).ok).toBe(false);
    },
  );

  test('refused in the declare attackers step when nobody attacked', () => {
    const g = table({ caster: 0 });
    g.advanceTo('declareAttackers');
    expect(g.state.turn.step).toBe('declareAttackers');
    expect(g.act(0).try.cast(WARCRAFT).ok).toBe(false);
  });

  test('refused in the beginning of combat of a second combat phase (2013-09-20 ruling), allowed in the first', () => {
    const g = table({ caster: 0, hand: { 0: [SECOND_WIND] }, lands: 7 });
    // the additional combat phase and main phase come right after this main phase; the turn's own combat follows them
    g.act(0).cast(SECOND_WIND, { pay: true });
    g.passAll();
    g.advanceTo('beginningOfCombat');
    expect(g.state.turnLog.combatPhases).toBe(1);
    expect(canCast(g, 0)).toBe(true);
    g.advanceTo('postcombatMain');
    expect(canCast(g, 0)).toBe(false);
    g.advanceTo('beginningOfCombat');
    expect(g.state.turn.step).toBe('beginningOfCombat');
    expect(g.state.turnLog.combatPhases).toBe(2);
    expect(canCast(g, 0)).toBe(false);
    expect(g.act(0).try.cast(WARCRAFT).ok).toBe(false);
  });

  test('the effect of a spell cast in the first combat still binds the second declaration', () => {
    const g = table({
      caster: 1,
      hand: { 0: [SECOND_WIND] },
      board: {
        0: [
          { name: BEAR, label: 'a' },
          { name: BEAR, label: 'b' },
        ],
      },
      lands: 7,
    });
    g.act(0).cast(SECOND_WIND, { pay: true });
    g.passAll();
    castAtBeginningOfCombat(g, 1);
    expect(attackDecision(g).seat).toBe(1);
    g.act(1).attack('a');
    // the first combat is over; the additional main phase and the turn's own combat follow
    g.advanceTo('postcombatMain');
    g.advanceTo('beginningOfCombat');
    expect(g.state.turnLog.combatPhases).toBe(2);
    g.advanceTo('declareAttackers', { attack: false });
    const second = attackDecision(g);
    expect(second.seat).toBe(1);
    expect(second.attackingPlayer).toBe(0);
    expect(attackerIds(second)).toEqual([g.id('b')]);
  });
});

describe('the condition beforeAttackers by step and combat phase (CR 508.1, 500.8)', () => {
  const holds = (step: StepId, combatPhases?: number): boolean => {
    const g = table({ caster: 0 });
    const state = {
      ...g.state,
      turn: { ...g.state.turn, step },
      turnLog: combatPhases === undefined ? g.state.turnLog : { ...g.state.turnLog, combatPhases },
    };
    return evaluateCondition(state, { kind: 'beforeAttackers' }, { controller: 0, source: null });
  };

  test('every step ahead of the first declare attackers step of the turn', () => {
    for (const step of ['untap', 'upkeep', 'draw', 'precombatMain'] as const) {
      expect(holds(step), step).toBe(true);
      expect(holds(step, 0), step).toBe(true);
    }
    // the beginning of combat step counts the combat phase it begins
    expect(holds('beginningOfCombat', 1)).toBe(true);
    // a test that places the game in this step directly has not counted the phase yet: it is still the first combat
    expect(holds('beginningOfCombat', 0)).toBe(true);
  });

  test('not from the declare attackers step on, in any phase', () => {
    for (const step of [
      'declareAttackers',
      'declareBlockers',
      'firstStrikeDamage',
      'combatDamage',
      'endOfCombat',
      'postcombatMain',
      'end',
      'cleanup',
    ] as const) {
      expect(holds(step, 1), step).toBe(false);
    }
  });

  test('not once a combat phase has been, in a main phase or in the beginning of the next combat phase', () => {
    expect(holds('precombatMain', 1)).toBe(false);
    expect(holds('beginningOfCombat', 2)).toBe(false);
    expect(holds('beginningOfCombat', 3)).toBe(false);
  });
});

describe('beforeAttackers for an activated ability (Loyal Retainers)', () => {
  const canActivate = (g: ScenarioGame): boolean =>
    getLegalActions(g.state, 0).some((a) => a.kind === 'activate' && a.object === g.id(RETAINER));

  test('before the first declare attackers step of the turn, and not in or after it', () => {
    const g = table({ caster: 1, board: { 0: [RETAINER] } });
    expect(canActivate(g)).toBe(true);
    g.advanceTo('beginningOfCombat');
    expect(canActivate(g)).toBe(true);
    g.advanceTo('declareAttackers');
    expect(canActivate(g)).toBe(false);
    g.advanceTo('postcombatMain');
    expect(canActivate(g)).toBe(false);
  });

  test('not in the beginning of combat of an additional combat phase (the 2013-09-20 ruling reads the same)', () => {
    const g = table({ caster: 1, hand: { 0: [SECOND_WIND] }, board: { 0: [RETAINER] }, lands: 7 });
    g.act(0).cast(SECOND_WIND, { pay: true });
    g.passAll();
    g.advanceTo('beginningOfCombat');
    expect(g.state.turnLog.combatPhases).toBe(1);
    expect(canActivate(g)).toBe(true);
    g.advanceTo('postcombatMain');
    g.advanceTo('beginningOfCombat');
    expect(g.state.turnLog.combatPhases).toBe(2);
    expect(canActivate(g)).toBe(false);
  });

  test("not in another player's turn", () => {
    const g = table({ caster: 1, board: { 1: [RETAINER] } });
    g.advanceTo('beginningOfCombat');
    toPriorityOf(g, 1);
    expect(getLegalActions(g.state, 1).some((a) => a.kind === 'activate')).toBe(false);
  });
});

describe('controlAttacks: the controller of the spell declares the attackers of the active player (CR 508.1)', () => {
  test('two seats: the caster is asked, with the creatures of the active player as candidates, and only the caster can answer', () => {
    const g = table({
      board: {
        0: [
          { name: BEAR, label: 'a' },
          { name: BEAR, label: 'b' },
        ],
        1: [BEAR],
      },
    });
    castAtBeginningOfCombat(g, 1);
    expect(g.state.turnLog.attacksChosenBy).toBe(1);
    const d = attackDecision(g);
    expect(d.seat).toBe(1);
    expect(d.attackingPlayer).toBe(0);
    expect(d.chosenBy).toBeUndefined();
    expect(attackerIds(d).sort()).toEqual([g.id('a'), g.id('b')].sort());
    // seat 0 cannot answer, and has nothing to do; seat 1 has the actions
    expect(errorOf(g.act(0).try.declareAttackers([]))).toBe('It is not your decision');
    expect(getLegalActions(g.state, 0)).toEqual([]);
    expect(getLegalActions(g.state, 1).some((a) => a.kind === 'declareAttackers')).toBe(true);
  });

  test("two seats and no planeswalker: no second stage, the attackers are the caster's choice, declared by the active player", () => {
    const g = table({
      board: {
        0: [
          { name: BEAR, label: 'a' },
          { name: BEAR, label: 'b' },
        ],
        1: [BEAR],
      },
    });
    castAtBeginningOfCombat(g, 1);
    g.act(1).attack('a');
    expect(g.state.pending?.kind).toBe('priority');
    expect(g.state.pending?.seat).toBe(0);
    const declared = g.events.filter((e) => e.kind === 'attackersDeclared');
    expect(declared).toHaveLength(1);
    expect(declared[0]).toMatchObject({ seat: 0 });
    expect(g.state.combat?.attackers.map((x) => x.object)).toEqual([g.id('a')]);
    expect(g.state.combat?.attackers[0]?.target).toEqual(player(1));
    g.expect.tapped('a', true);
    g.expect.tapped('b', false);
    g.expect.invariants();
  });

  test('the caster may declare no attackers: nothing attacks, and combat goes on without the blockers', () => {
    const g = table({ board: { 0: [BEAR], 1: [BEAR] } });
    castAtBeginningOfCombat(g, 1);
    g.act(1).noAttackers();
    expect(g.state.pending?.kind).toBe('priority');
    expect(g.state.combat?.attackers ?? []).toEqual([]);
    expect(g.state.objects[g.id({ name: BEAR, seat: 0 })]?.tapped).toBe(false);
  });

  test("the blocks are the caster's too (controlBlocks), and the effects end with the turn", () => {
    const g = table({ board: { 0: [{ name: BEAR, label: 'a' }], 1: [BEAR] } });
    castAtBeginningOfCombat(g, 1);
    g.act(1).attack('a');
    g.advanceTo('declareBlockers');
    g.passAll();
    const blocks = g.state.pending;
    if (blocks?.kind !== 'declareBlockers') throw new Error(`pending is ${blocks?.kind}`);
    expect(blocks.seat).toBe(1);
    g.act(1).noBlocks();
    g.advanceTo('postcombatMain');
    g.advanceTo('declareAttackers', { turn: 'next', attack: false });
    expect(g.state.turnLog.attacksChosenBy).toBeUndefined();
    expect(g.state.turnLog.blocksChosenBy).toBeUndefined();
    // seat 1's own turn: seat 1 declares for itself, with no redirect
    const next = attackDecision(g);
    expect(next.seat).toBe(1);
    expect(next.attackingPlayer).toBeUndefined();
  });

  test('the caster is the active player: no redirect', () => {
    const g = table({ caster: 0, board: { 0: [BEAR], 1: [BEAR] } });
    castAtBeginningOfCombat(g, 0);
    expect(g.state.turnLog.attacksChosenBy).toBe(0);
    const d = attackDecision(g);
    expect(d.seat).toBe(0);
    expect(d.attackingPlayer).toBeUndefined();
    expect(d.chosenBy).toBeUndefined();
    g.act(0).attack(BEAR);
    expect(g.state.pending?.kind).toBe('priority');
    g.advanceTo('declareBlockers');
    g.passAll();
    const blocks = g.state.pending;
    // the same player chooses the blocks of the defender
    if (blocks?.kind !== 'declareBlockers') throw new Error(`pending is ${blocks?.kind}`);
    expect(blocks.seat).toBe(0);
    expect(blocks.defender).toBe(1);
  });

  test('the rules still bind the declaration (CR 508.1a, 508.1c, 508.1d): who can attack, who must', () => {
    const g = table({
      board: {
        0: [
          { name: BEAR, label: 'ready' },
          { name: BEAR, label: 'fresh', fresh: true },
          { name: WALL, label: 'wall' },
          { name: BERSERKER, label: 'berserker' },
        ],
        1: [BEAR],
      },
    });
    castAtBeginningOfCombat(g, 1);
    const d = attackDecision(g);
    // summoning-sick and defender creatures are not candidates
    expect(attackerIds(d).sort()).toEqual([g.id('ready'), g.id('berserker')].sort());
    expect(d.mustAttack).toEqual([g.id('berserker')]);
    expect(g.act(1).try.declareAttackers([{ attacker: 'fresh' }]).ok).toBe(false);
    expect(g.act(1).try.declareAttackers([{ attacker: 'wall' }]).ok).toBe(false);
    // the creature that attacks each combat if able must be in it
    expect(g.act(1).try.declareAttackers([])).toEqual({
      ok: false,
      error: 'A creature that attacks each combat if able must attack',
    });
    expect(g.act(1).try.declareAttackers([{ attacker: 'ready' }]).ok).toBe(false);
    const before = g.hash();
    expect(g.act(1).try.declareAttackers([{ attacker: 'berserker' }]).ok).toBe(true);
    expect(g.hash()).not.toBe(before);
    expect(g.state.combat?.attackers.map((x) => x.object)).toEqual([g.id('berserker')]);
  });

  test("a creature of the caster does not attack: only the active player's creatures are candidates", () => {
    const g = table({
      board: { 0: [{ name: BEAR, label: 'a' }], 1: [{ name: BEAR, label: 'mine' }] },
    });
    castAtBeginningOfCombat(g, 1);
    expect(attackerIds(attackDecision(g))).toEqual([g.id('a')]);
    expect(
      g.act(1).try.action({
        kind: 'declareAttackers',
        attacks: [{ attacker: g.id('mine'), target: player(0) }],
      }).ok,
    ).toBe(false);
  });

  test('every action the first stage lists is accepted, with two, three and four seats', () => {
    for (const seats of [2, 3, 4] as const) {
      const g = table({
        seats,
        caster: (seats - 1) as SeatId,
        board: { 0: [{ name: BEAR, label: 'a' }, { name: BEAR, label: 'b' }, BERSERKER] },
      });
      castAtBeginningOfCombat(g, (seats - 1) as SeatId);
      const d = attackDecision(g);
      expect(d.seat).toBe(seats - 1);
      const actions = getLegalActions(g.state, d.seat).filter((a) => a.kind !== 'concede');
      expect(actions.length).toBeGreaterThan(0);
      for (const a of actions) expect(applyAction(g.state, d.seat, a).ok).toBe(true);
      // and the player who is not the caster is offered nothing
      expect(getLegalActions(g.state, 0)).toEqual([]);
    }
  });
});

describe('the second stage: the active player says what each chosen creature attacks (2008 ruling)', () => {
  const walkerGame = () =>
    table({
      board: {
        0: [
          { name: BEAR, label: 'a' },
          { name: BEAR, label: 'b' },
          { name: BEAR, label: 'c' },
        ],
        1: [PLANESWALKER],
      },
    });

  test('a planeswalker among the targets: the caster chooses the group, then the active player is asked', () => {
    const g = walkerGame();
    castAtBeginningOfCombat(g, 1);
    const first = attackDecision(g);
    expect(first.seat).toBe(1);
    expect(first.attackingPlayer).toBe(0);
    g.act(1).attack(['a', 'b']);
    const second = attackDecision(g);
    expect(second.seat).toBe(0);
    expect(second.chosenBy).toBe(1);
    expect(second.attackingPlayer).toBeUndefined();
    expect(attackerIds(second).sort()).toEqual([g.id('a'), g.id('b')].sort());
    expect([...second.mustAttack].sort()).toEqual([g.id('a'), g.id('b')].sort());
    expect(second.chosenAttacks?.map((x) => x.attacker).sort()).toEqual(
      [g.id('a'), g.id('b')].sort(),
    );
    // each chosen creature can attack the player or the planeswalker
    for (const c of second.candidates) expect(c.targets).toHaveLength(2);
    // nothing is declared yet
    expect(g.state.combat).toBeNull();
    g.expect.tapped('a', false);
    // only the active player answers
    expect(errorOf(g.act(1).try.declareAttackers([{ attacker: 'a' }, { attacker: 'b' }]))).toBe(
      'It is not your decision',
    );
    expect(getLegalActions(g.state, 1)).toEqual([]);
  });

  test('the active player aims each chosen creature; the group cannot grow or shrink or change', () => {
    const g = walkerGame();
    castAtBeginningOfCombat(g, 1);
    g.act(1).attack(['a', 'b']);
    const before = g.hash();
    const refused = (attacks: { attacker: string; target?: string | { player: SeatId } }[]) =>
      g.act(0).try.declareAttackers(attacks);
    // adding a creature, leaving one out, swapping one for another
    expect(refused([{ attacker: 'a' }, { attacker: 'b' }, { attacker: 'c' }])).toEqual({
      ok: false,
      error: 'Those creatures were chosen to attack',
    });
    expect(errorOf(refused([{ attacker: 'a' }]))).toBe('Those creatures were chosen to attack');
    expect(errorOf(refused([]))).toBe('Those creatures were chosen to attack');
    expect(errorOf(refused([{ attacker: 'a' }, { attacker: 'c' }]))).toBe(
      'Those creatures were chosen to attack',
    );
    expect(refused([{ attacker: 'a' }, { attacker: 'a' }]).ok).toBe(false);
    g.expect.hash(before);
    // aimed as the active player wishes
    g.act(0).declareAttackers([
      { attacker: 'a', target: PLANESWALKER },
      { attacker: 'b', target: { player: 1 } },
    ]);
    expect(g.state.pending?.kind).toBe('priority');
    expect(g.state.pending?.seat).toBe(0);
    const declared = g.state.combat?.attackers ?? [];
    expect(declared.map((x) => x.object).sort()).toEqual([g.id('a'), g.id('b')].sort());
    expect(declared.find((x) => x.object === g.id('a'))?.target).toEqual({
      kind: 'permanent',
      object: g.id(PLANESWALKER),
    });
    expect(declared.find((x) => x.object === g.id('b'))?.target).toEqual(player(1));
    expect(g.events.filter((e) => e.kind === 'attackersDeclared')).toHaveLength(1);
    expect(g.events.find((e) => e.kind === 'attackersDeclared')).toMatchObject({ seat: 0 });
    g.expect.invariants();
  });

  test("every action of both stages is accepted, the second lists the caster's choice first and every other aim", () => {
    const g = walkerGame();
    castAtBeginningOfCombat(g, 1);
    g.act(1).attack(['a', 'b']);
    const d = attackDecision(g);
    const actions = getLegalActions(g.state, 0).filter(
      (a): a is Extract<Action, { kind: 'declareAttackers' }> => a.kind === 'declareAttackers',
    );
    // the caster's own declaration comes first
    expect(actions[0]?.attacks).toEqual(d.chosenAttacks);
    // every list names exactly the group, and aims the group at the player, the planeswalker, or each alone at the planeswalker
    for (const a of actions) {
      expect(a.attacks.map((x) => x.attacker).sort()).toEqual([g.id('a'), g.id('b')].sort());
      expect(applyAction(g.state, 0, a).ok).toBe(true);
    }
    const aimsAtWalker = actions.map(
      (a) => a.attacks.filter((x) => x.target.kind === 'permanent').length,
    );
    expect(aimsAtWalker).toEqual(expect.arrayContaining([0, 1, 2]));
    // no list is repeated
    expect(new Set(actions.map((a) => JSON.stringify(a))).size).toBe(actions.length);
  });

  test('a lone chosen creature is still asked about, when it has a choice of what to attack', () => {
    const g = walkerGame();
    castAtBeginningOfCombat(g, 1);
    const d = attackDecision(g);
    // with a planeswalker every candidate has two targets, so the second stage is asked even for one creature
    g.act(1).attack('a');
    expect(attackDecision(g).chosenBy).toBe(1);
    expect(attackerIds(attackDecision(g))).toEqual([g.id('a')]);
    expect(d.candidates.every((c) => c.targets.length === 2)).toBe(true);
  });

  test('the chosen group of no creature is declared at once', () => {
    const g = walkerGame();
    castAtBeginningOfCombat(g, 1);
    g.act(1).noAttackers();
    expect(g.state.pending?.kind).toBe('priority');
    expect(g.state.combat?.attackers ?? []).toEqual([]);
  });
});

describe('three and four seats', () => {
  test("the caster chooses the group at seat 0's turn, seat 0 chooses the opponent each attacks, the caster declares the blocks of every defender in turn order", () => {
    const g = table({
      seats: 3,
      caster: 2,
      board: {
        0: [
          { name: BEAR, label: 'a' },
          { name: BEAR, label: 'b' },
        ],
        1: [BEAR],
        2: [BEAR],
      },
    });
    castAtBeginningOfCombat(g, 2);
    const first = attackDecision(g);
    expect([first.seat, first.attackingPlayer]).toEqual([2, 0]);
    // with several opponents each candidate may attack both of them
    for (const c of first.candidates) expect(c.targets).toEqual([player(1), player(2)]);
    expect(errorOf(g.act(0).try.declareAttackers([]))).toBe('It is not your decision');
    g.act(2).declareAttackers([
      { attacker: 'a', target: { player: 1 } },
      { attacker: 'b', target: { player: 1 } },
    ]);
    const second = attackDecision(g);
    expect([second.seat, second.chosenBy]).toEqual([0, 2]);
    expect(second.chosenAttacks).toEqual([
      { attacker: g.id('a'), target: player(1) },
      { attacker: g.id('b'), target: player(1) },
    ]);
    expect(g.act(2).try.declareAttackers([{ attacker: 'a', target: { player: 1 } }]).ok).toBe(
      false,
    );
    // seat 0 sends one at seat 1 and one at seat 2: the caster itself
    g.act(0).declareAttackers([
      { attacker: 'a', target: { player: 1 } },
      { attacker: 'b', target: { player: 2 } },
    ]);
    expect(g.state.combat?.attackers.map((x) => [x.object, x.target])).toEqual([
      [g.id('a'), player(1)],
      [g.id('b'), player(2)],
    ]);
    g.advanceTo('declareBlockers');
    g.passAll();
    const one = g.state.pending;
    if (one?.kind !== 'declareBlockers') throw new Error(`pending is ${one?.kind}`);
    // the caster blocks for seat 1 first, then for itself
    expect([one.seat, one.defender]).toEqual([2, 1]);
    g.choose(2, { kind: 'declareBlockers', blocks: [] });
    const two = g.state.pending;
    if (two?.kind !== 'declareBlockers') throw new Error(`pending is ${two?.kind}`);
    expect(two.seat).toBe(2);
    expect(two.defender ?? two.seat).toBe(2);
    g.expect.invariants();
  });

  test('every action of both stages is accepted at three and four seats', () => {
    for (const seats of [3, 4] as const) {
      const g = table({
        seats,
        caster: (seats - 1) as SeatId,
        board: {
          0: [
            { name: BEAR, label: 'a' },
            { name: BEAR, label: 'b' },
          ],
          1: [PLANESWALKER],
        },
      });
      castAtBeginningOfCombat(g, (seats - 1) as SeatId);
      g.act((seats - 1) as SeatId).declareAttackers([
        { attacker: 'a', target: { player: 1 } },
        { attacker: 'b', target: { player: 2 } },
      ]);
      const d = attackDecision(g);
      expect(d.seat).toBe(0);
      const actions = getLegalActions(g.state, 0).filter((a) => a.kind !== 'concede');
      expect(actions.length).toBeGreaterThan(1);
      for (const a of actions) expect(applyAction(g.state, 0, a).ok).toBe(true);
      // the caster's declaration is listed first and stays legal
      expect(actions[0]).toEqual({ kind: 'declareAttackers', attacks: d.chosenAttacks });
      // an opponent of the active player other than the caster is offered nothing
      expect(getLegalActions(g.state, 1)).toEqual([]);
    }
  });

  test('the caster concedes while choosing: the active player declares for themself (CR 800.4a)', () => {
    const g = table({
      seats: 3,
      caster: 2,
      board: { 0: [{ name: BEAR, label: 'a' }], 1: [BEAR] },
    });
    castAtBeginningOfCombat(g, 2);
    expect(attackDecision(g).seat).toBe(2);
    g.choose(2, { kind: 'concede' });
    expect(g.state.seats[2]?.hasLost).toBe(true);
    const d = attackDecision(g);
    expect(d.seat).toBe(0);
    expect(d.attackingPlayer).toBeUndefined();
    expect(d.chosenBy).toBeUndefined();
    expect(attackerIds(d)).toEqual([g.id('a')]);
    // the effect no longer redirects the later declarations of the turn, and the game goes on
    g.act(0).declareAttackers([{ attacker: 'a', target: { player: 1 } }]);
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.invariants();
  });
});

describe('what attacking costs stays with the active player (CR 508.1g, 508.1h, 733)', () => {
  test('the cost to attack is paid by the active player, and taking the declaration back asks the caster again', () => {
    const g = table({ board: { 0: [{ name: BEAR, label: 'a' }], 1: [TOLL] } });
    castAtBeginningOfCombat(g, 1);
    g.act(1).attack('a');
    const pay = g.state.pending;
    if (pay?.kind !== 'payMana') throw new Error(`pending is ${pay?.kind}`);
    expect(pay.seat).toBe(0);
    expect(pay.purpose).toBe('attackTax');
    // the caster cannot pay, nor take it back
    expect(errorOf(g.act(1).try.action({ kind: 'cancel' }))).toBe('It is not your decision');
    expect(g.act(1).try.action({ kind: 'payAuto' }).ok).toBe(false);
    // the active player takes the declaration back: the caster is asked again
    g.act(0).cancel();
    const again = attackDecision(g);
    expect([again.seat, again.attackingPlayer]).toEqual([1, 0]);
    expect(g.state.combat).toBeNull();
    g.expect.tapped('a', false);
    // and declares again; this time the active player pays
    g.act(1).attack('a');
    g.act(0).payAuto();
    expect(g.state.pending?.kind).toBe('priority');
    expect(g.state.combat?.attackers.map((x) => x.object)).toEqual([g.id('a')]);
    g.expect.invariants();
  });

  test('exert is asked of the active player; taking it back asks the caster again', () => {
    const g = table({ board: { 0: [{ name: GUARD, label: 'g' }], 1: [BEAR] } });
    castAtBeginningOfCombat(g, 1);
    g.act(1).attack('g');
    const exert = g.state.pending;
    if (exert?.kind !== 'confirmOptional') throw new Error(`pending is ${exert?.kind}`);
    expect([exert.seat, exert.purpose]).toEqual([0, 'exert']);
    expect(errorOf(g.act(1).try.action({ kind: 'acceptOptional' }))).toBe(
      'It is not your decision',
    );
    g.act(0).cancel();
    const again = attackDecision(g);
    expect([again.seat, again.attackingPlayer]).toEqual([1, 0]);
    g.act(1).attack('g');
    g.act(0).accept();
    expect(g.state.pending?.kind).toBe('priority');
    expect(g.state.combat?.attackers).toHaveLength(1);
  });

  test('with a planeswalker the cost follows the second stage, whose declaration the active player makes', () => {
    const g = table({
      board: { 0: [{ name: BEAR, label: 'a' }], 1: [AEGIS, PLANESWALKER] },
    });
    castAtBeginningOfCombat(g, 1);
    g.act(1).attack('a');
    expect(attackDecision(g).seat).toBe(0);
    g.act(0).attack('a', PLANESWALKER);
    const pay = g.state.pending;
    if (pay?.kind !== 'payMana') throw new Error(`pending is ${pay?.kind}`);
    expect(pay.seat).toBe(0);
    g.act(0).cancel();
    // the declaration is taken back to the caster, who chooses the group again
    const again = attackDecision(g);
    expect([again.seat, again.attackingPlayer]).toEqual([1, 0]);
  });
});

describe("the scenario DSL names the active player's creatures when another player chooses them", () => {
  test('canAttack reads the candidates of the active player, and playCombat answers for the caster', () => {
    const g = table({
      board: {
        0: [
          { name: BEAR, label: 'a' },
          { name: WALL, label: 'wall' },
        ],
        1: [BEAR],
      },
    });
    castAtBeginningOfCombat(g, 1);
    g.expect.canAttack('a');
    g.expect.canAttack('wall', false);
    g.playCombat({ attack: ['a'], block: [] });
    expect(g.state.combat?.attackers.map((x) => x.object)).toEqual([g.id('a')]);
    expect(g.events.find((e) => e.kind === 'attackersDeclared')).toMatchObject({ seat: 0 });
  });

  test('advanceTo walks past the question the way it walks past any other', () => {
    const g = table({ board: { 0: [BERSERKER], 1: [BEAR] } });
    castAtBeginningOfCombat(g, 1);
    g.advanceTo('declareBlockers');
    // the required creature was declared for the active player
    expect(g.state.combat?.attackers).toHaveLength(1);
    expect(g.events.find((e) => e.kind === 'attackersDeclared')).toMatchObject({ seat: 0 });
  });
});
