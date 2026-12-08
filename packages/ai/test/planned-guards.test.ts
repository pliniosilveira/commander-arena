// The guards of a turn plan against moves that are not legal when their turn comes (issue 624): in a comparison of
// 360 plans of Claude on 60 precon positions, 12% broke mid-turn, three in four because the mana ran out before a
// later spell, and most of the rest because a later step named a card the plan had just cast or played by its id in
// the hand, which it no longer has on the battlefield (CR 400.7). And the main-phase tier: no call when there is
// nothing to plan, the cheap model for a land drop and attacks. Offline, fake advisors, the scenario DSL.
import type { Action, CardDefinition, PendingDecision } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import type { PlanNote } from '../src/plan-types';
import { PlannedAgent } from '../src/planned-agent';
import { FETCH_LAND } from './blunders/cards';
import { CTX, drive, FakeAdvisor, plan, planned, StubExecutor, step } from './planned-helpers';

const BEARS = 'Grizzly Bears';
const BOLT = 'Lightning Bolt';
const TAPPED_LAND = 'SYNTHETIC Sulking Tarn';
const V3 = 'SYNTHETIC Vanilla 3/3';
const ELVES = 'Llanowar Elves';

/** SYNTHETIC: a filter land, "{1}, {T}: Add {U}{R}." */
const FILTER_LAND: CardDefinition = {
  oracleId: null,
  name: 'SYNTHETIC Sifting Lake',
  layout: 'normal',
  faces: [
    {
      name: 'SYNTHETIC Sifting Lake',
      manaCost: null,
      supertypes: [],
      types: ['land'],
      subtypes: [],
      colors: [],
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      oracleText: '{1}, {T}: Add {U}{R}.',
      abilities: [
        {
          kind: 'mana',
          cost: [{ kind: 'mana', symbols: ['1'] }, { kind: 'tap' }],
          production: { kind: 'fixed', mana: ['U', 'R'] },
        },
      ],
      spell: null,
    },
  ],
  colorIdentity: ['U', 'R'],
  support: 'supported',
};

function pending(g: ScenarioGame, seat: number): PendingDecision {
  const p = g.view(seat).pending;
  if (p === null) throw new Error(`seat ${seat} has no decision`);
  return p;
}

const triggers = (notes: readonly PlanNote[]) =>
  notes.flatMap((n) => (n.kind === 'trigger' ? [n.trigger] : []));

/** Seat 0 in its precombat main phase with `hand` and `battlefield`. */
function board(hand: string[], battlefield: string[], fetch = false): ScenarioGame {
  let b = fetch
    ? scenario().define(FETCH_LAND).define(FILTER_LAND).seat(0)
    : scenario().define(FILTER_LAND).seat(0);
  if (hand.length > 0) b = b.hand(...hand);
  if (battlefield.length > 0) b = b.battlefield(...battlefield);
  return b
    .library('Island', { count: 10 })
    .seat(1)
    .library('Island', { count: 10 })
    .at('precombatMain', { active: 0 })
    .build();
}

async function first(g: ScenarioGame, advisor: FakeAdvisor) {
  const agent = new PlannedAgent({ executor: new StubExecutor(), advisor });
  const action = await agent.decide(g.view(0), pending(g, 0), CTX);
  return { agent, action };
}

describe('the mana check of a plan on arrival', () => {
  test('a spell the mana cannot pay after the one before it is dropped, and the record says so', async () => {
    const g = board([BEARS, BOLT], ['Forest', 'Mountain']);
    const advisor = new FakeAdvisor([
      planned(
        plan({
          steps: [
            step({ action: 'cast', object: g.id(BEARS) }),
            step({ action: 'cast', object: g.id(BOLT), targets: [{ object: null, player: 1 }] }),
          ],
        }),
      ),
    ]);
    const { agent, action } = await first(g, advisor);
    expect(action).toEqual({ kind: 'castSpell', object: g.id(BEARS) });
    expect(agent.currentPlan?.steps.map((s) => s.object)).toEqual([g.id(BEARS)]);
    expect(triggers(agent.drainNotes())).toContainEqual(
      expect.objectContaining({
        rule: 'unpayable-step',
        outcome: 'skipped',
        text: `step 2 of the plan: cast ${BOLT}`,
      }),
    );
    // The Bears resolve and the turn goes on with no new plan: nothing broke.
    g.choose(0, action);
    await drive(g, agent, (x) => x.state.turn.step !== 'precombatMain', 0, 20);
    expect(advisor.plans).toHaveLength(1);
  });

  test('a land that enters tapped makes no mana this turn', async () => {
    const g = board([TAPPED_LAND, BEARS], ['Forest']);
    const advisor = new FakeAdvisor([
      planned(
        plan({
          steps: [
            step({ action: 'playLand', object: g.id(TAPPED_LAND) }),
            step({ action: 'cast', object: g.id(BEARS) }),
          ],
        }),
      ),
    ]);
    const { agent } = await first(g, advisor);
    expect(agent.currentPlan?.steps.map((s) => s.action)).toEqual(['playLand']);
  });

  test('an untapped land drop pays for the spell after it: nothing is dropped', async () => {
    const g = board(['Mountain', BEARS], ['Forest']);
    const advisor = new FakeAdvisor([
      planned(
        plan({
          steps: [
            step({ action: 'playLand', object: g.id('Mountain') }),
            step({ action: 'cast', object: g.id(BEARS) }),
          ],
        }),
      ),
    ]);
    const { agent } = await first(g, advisor);
    expect(agent.currentPlan?.steps.map((s) => s.action)).toEqual(['playLand', 'cast']);
    expect(triggers(agent.drainNotes()).some((t) => t.rule === 'unpayable-step')).toBe(false);
  });

  test('a creature’s "{T}: Add" makes no mana the turn it is cast (CR 302.6): the spell after it is dropped', async () => {
    const g = board([ELVES, BEARS], ['Forest', 'Forest']);
    const advisor = new FakeAdvisor([
      planned(
        plan({
          steps: [
            step({ action: 'cast', object: g.id(ELVES) }),
            step({ action: 'cast', object: g.id(BEARS) }),
          ],
        }),
      ),
    ]);
    const { agent } = await first(g, advisor);
    expect(agent.currentPlan?.steps.map((s) => s.object)).toEqual([g.id(ELVES)]);
  });

  test('a filter land counts as the mana it adds less the mana it costs', async () => {
    const g = board([FILTER_LAND.name, BEARS, BOLT, ELVES], ['Forest', 'Mountain']);
    const advisor = new FakeAdvisor([
      planned(
        plan({
          steps: [
            step({ action: 'playLand', object: g.id(FILTER_LAND.name) }),
            step({ action: 'cast', object: g.id(BEARS) }),
            step({ action: 'cast', object: g.id(BOLT), targets: [{ object: null, player: 1 }] }),
            step({ action: 'cast', object: g.id(ELVES) }),
          ],
        }),
      ),
    ]);
    const { agent } = await first(g, advisor);
    // Three mana in all (two lands, and the filter land turns one into two): the Bears and the Bolt, not the Elves.
    expect(agent.currentPlan?.steps.map((s) => s.object)).toEqual([
      g.id(FILTER_LAND.name),
      g.id(BEARS),
      g.id(BOLT),
    ]);
  });

  test('after a mana rock the count stops: the spell its mana pays is kept', async () => {
    const g = board(['Sol Ring', BEARS], ['Forest', 'Forest']);
    const advisor = new FakeAdvisor([
      planned(
        plan({
          steps: [
            step({ action: 'cast', object: g.id('Sol Ring') }),
            step({ action: 'cast', object: g.id(BEARS) }),
          ],
        }),
      ),
    ]);
    const { agent } = await first(g, advisor);
    expect(agent.currentPlan?.steps).toHaveLength(2);
  });
});

describe('the payment of a planned spell', () => {
  test('it leaves the land of the colour a later spell of the plan needs', async () => {
    const g = board([BEARS, BOLT], ['Forest', 'Mountain', 'Island']);
    const mountain = g.id('Mountain');
    const bolt = g.id(BOLT);
    const advisor = new FakeAdvisor([
      planned(
        plan({
          steps: [
            step({ action: 'cast', object: g.id(BEARS) }),
            step({ action: 'cast', object: bolt, targets: [{ object: null, player: 1 }] }),
          ],
        }),
      ),
    ]);
    const agent = new PlannedAgent({ executor: new StubExecutor(), advisor });
    const taken = await drive(g, agent, (x) => x.state.turn.step !== 'precombatMain', 0, 30);
    const pay = taken.find(
      (a): a is Extract<Action, { kind: 'payManual' }> => a.kind === 'payManual',
    );
    expect(pay?.taps.map((t) => t.object)).not.toContain(mountain);
    expect(taken).toContainEqual({ kind: 'castSpell', object: bolt });
    expect(advisor.plans).toHaveLength(1);
  });
});

describe('a card the plan played has a new id (CR 400.7)', () => {
  test('a land played, then its ability activated: the step finds the land on the battlefield', async () => {
    const g = board([FETCH_LAND.name], [], true);
    const inHand = g.id(FETCH_LAND.name);
    const advisor = new FakeAdvisor([
      planned(
        plan({
          steps: [
            step({ action: 'playLand', object: inHand }),
            step({ action: 'activate', object: inHand }),
          ],
        }),
      ),
    ]);
    const { agent, action } = await first(g, advisor);
    expect(action).toEqual({ kind: 'playLand', object: inHand });
    g.choose(0, action);
    const onBattlefield = g.view(0).battlefield.find((o) => o.name === FETCH_LAND.name)?.id;
    expect(onBattlefield).toBeDefined();
    expect(await agent.decide(g.view(0), pending(g, 0), CTX)).toMatchObject({
      kind: 'activate',
      object: onBattlefield,
    });
    expect(advisor.plans).toHaveLength(1);
    expect(triggers(agent.drainNotes()).some((t) => t.rule === 'object-gone')).toBe(false);
  });
});

describe('the scheduled main-phase plan', () => {
  test('nothing to play and no creature that can attack: no call, and the skip in the record', async () => {
    const advisor = new FakeAdvisor([planned(plan())]);
    const { agent } = await first(board([], ['Forest']), advisor);
    expect(advisor.plans).toHaveLength(0);
    expect(triggers(agent.drainNotes())).toContainEqual(
      expect.objectContaining({ rule: 'main-plan', outcome: 'skipped' }),
    );
  });

  test('only a land drop: the checker’s model writes the plan', async () => {
    const advisor = new FakeAdvisor([planned(plan())]);
    await first(board(['Forest'], []), advisor);
    expect(advisor.plans.map((r) => [r.reason, r.role])).toEqual([['main', 'checker']]);
  });

  test('only a creature that can attack: the checker’s model', async () => {
    const advisor = new FakeAdvisor([planned(plan())]);
    await first(board([], [V3]), advisor);
    expect(advisor.plans.map((r) => [r.reason, r.role])).toEqual([['main', 'checker']]);
  });

  test('a spell the seat can pay for: the planner', async () => {
    const advisor = new FakeAdvisor([planned(plan())]);
    await first(board([BEARS], ['Forest', 'Forest']), advisor);
    expect(advisor.plans.map((r) => [r.reason, r.role])).toEqual([['main', 'planner']]);
  });
});
