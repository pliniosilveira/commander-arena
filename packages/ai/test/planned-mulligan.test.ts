// The Claude opponent's mulligan (issue 624): one planner call at each mulligan decision of its seat, its answer
// checked against the engine's decision, the bottom cards answered from the same response, the fallback to the
// executor, the call log and the disagreement record. Offline: real games of the arena decks, a fake advisor.
import {
  type Action,
  applyAction,
  createGame,
  type GameState,
  getView,
  type PendingDecision,
  type SeatId,
} from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import type { Agent } from '../src/agent';
import { ARENA_DECKS } from '../src/arena-decks';
import type { MulliganReply, MulliganRequest, PlanAdvisor, PlanNote } from '../src/plan-types';
import { PlannedAgent } from '../src/planned-agent';
import { CTX, fixedAgent, plan, StubExecutor } from './planned-helpers';

type Answer = MulliganReply | Error | ((r: MulliganRequest) => MulliganReply);

/** An advisor that answers the mulligan from a queue and records the requests. */
function mulliganAdvisor(answers: Answer[]) {
  const requests: MulliganRequest[] = [];
  const advisor: PlanAdvisor = {
    plan: async () => ({ ok: true, plan: plan(), model: 'fake' }),
    check: async () => ({ ok: true, holds: true, reason: 'fine', model: 'fake' }),
    async mulligan(r) {
      requests.push(r);
      const a = answers.shift();
      if (a === undefined) throw new Error('no answer queued');
      if (a instanceof Error) throw a;
      return typeof a === 'function' ? a(r) : a;
    },
  };
  return { advisor, requests };
}

const keep =
  (bottom: (r: MulliganRequest) => string[] = () => []): Answer =>
  (r) => ({
    ok: true,
    answer: { decision: 'keep', bottom: bottom(r), reason: 'two lands and a curve' },
    model: 'claude-sonnet-5-5',
    usage: { input: 900, output: 80, cacheRead: 0, cacheWrite: 0 },
  });
const mull: Answer = {
  ok: true,
  answer: { decision: 'mulligan', bottom: [], reason: 'no land' },
  model: 'claude-sonnet-5-5',
};

/** A new game at its first mulligan decision; `seat` is the seat asked. */
function newGame(seed = 3): { state: GameState; seat: SeatId } {
  const deck = ARENA_DECKS[0];
  if (deck === undefined) throw new Error('need an arena deck');
  const state = createGame({ seed, decks: [deck, deck] }).state;
  const seat = state.pending?.seat;
  if (seat === undefined) throw new Error('no mulligan decision');
  return { state, seat };
}

function decisionOf(state: GameState, seat: SeatId): PendingDecision {
  const d = getView(state, seat).pending;
  if (d === null) throw new Error('no decision');
  return d;
}

function act(state: GameState, seat: SeatId, action: Action): GameState {
  const r = applyAction(state, seat, action);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

/** `seat` takes a mulligan: it declares one, the other seat keeps when it is asked in the same round (CR 103.5), and the mulligan is taken. */
function mulligan(state: GameState, seat: SeatId): GameState {
  let next = act(state, seat, { kind: 'takeMulligan' });
  for (let d = next.pending; d?.kind === 'mulligan' && d.seat !== seat; d = next.pending) {
    next = act(next, d.seat, { kind: 'keepHand' });
  }
  return next;
}

const ask = (agent: Agent, state: GameState, seat: SeatId) =>
  agent.decide(getView(state, seat), decisionOf(state, seat), CTX);

const calls = (notes: readonly PlanNote[]) =>
  notes.flatMap((n) => (n.kind === 'call' ? [n.call] : []));

describe("Claude's mulligan", () => {
  test('keep: one planner call, logged as the scheduled mulligan, with the reason in a note', async () => {
    const { state, seat } = newGame();
    const { advisor, requests } = mulliganAdvisor([keep()]);
    const agent = new PlannedAgent({ executor: new StubExecutor(), advisor });
    expect(await ask(agent, state, seat)).toEqual({ kind: 'keepHand' });
    expect(requests[0]).toMatchObject({ mulligans: 0, bottomIfKeep: 0, freeFirstMulligan: false });
    expect(requests[0]?.hand).toHaveLength(7);
    const notes = agent.drainNotes();
    expect(calls(notes)).toMatchObject([
      { kind: 'mulligan', reason: 'scheduled mulligan', outcome: 'ok', model: 'claude-sonnet-5-5' },
    ]);
    expect(notes).toContainEqual(
      expect.objectContaining({
        kind: 'mulligan',
        decision: 'keep',
        reason: 'two lands and a curve',
      }),
    );
    expect(agent.status).toMatchObject({ mode: 'claude' });
  });

  test('mulligan: the hand is sent back', async () => {
    const { state, seat } = newGame();
    const { advisor } = mulliganAdvisor([mull]);
    const agent = new PlannedAgent({ executor: new StubExecutor(), advisor });
    expect(await ask(agent, state, seat)).toEqual({ kind: 'takeMulligan' });
  });

  test('keep after a mulligan: the bottom cards come from the same answer, without a second call', async () => {
    const start = newGame();
    const seat = start.seat;
    const state = mulligan(start.state, seat);
    const { advisor, requests } = mulliganAdvisor([keep((r) => [r.hand[6]?.id ?? ''])]);
    const agent = new PlannedAgent({
      executor: new StubExecutor(),
      advisor,
      mulliganRules: { freeFirst: false },
    });
    expect(await ask(agent, state, seat)).toEqual({ kind: 'keepHand' });
    expect(requests[0]).toMatchObject({ mulligans: 1, bottomIfKeep: 1, bottomAfterNext: 2 });
    const kept = act(state, seat, { kind: 'keepHand' });
    expect(decisionOf(kept, seat).kind).toBe('mulliganBottom');
    const chosen = requests[0]?.hand[6]?.id;
    expect(await ask(agent, kept, seat)).toEqual({ kind: 'chooseCards', objects: [chosen] });
    expect(requests).toHaveLength(1);
  });

  test('prepare starts the call before the decision is asked and decide reuses its answer', async () => {
    const { state, seat } = newGame();
    const { advisor, requests } = mulliganAdvisor([keep()]);
    const agent = new PlannedAgent({ executor: new StubExecutor(), advisor });
    agent.prepare(getView(state, seat), decisionOf(state, seat), CTX);
    expect(requests).toHaveLength(1);
    expect(await ask(agent, state, seat)).toEqual({ kind: 'keepHand' });
    expect(requests).toHaveLength(1);
    expect(calls(agent.drainNotes())).toMatchObject([{ kind: 'mulligan', outcome: 'ok' }]);
  });

  test('a prepared answer is used once: the next mulligan decision calls the advisor again', async () => {
    const { state, seat } = newGame();
    const { advisor, requests } = mulliganAdvisor([mull, keep()]);
    const agent = new PlannedAgent({ executor: new StubExecutor(), advisor });
    agent.prepare(getView(state, seat), decisionOf(state, seat), CTX);
    expect(await ask(agent, state, seat)).toEqual({ kind: 'takeMulligan' });
    const again = mulligan(state, seat);
    expect(await ask(agent, again, seat)).toEqual({ kind: 'keepHand' });
    expect(requests).toHaveLength(2);
  });

  test('a prepared call that fails falls back to the executor like an unprepared one', async () => {
    const { state, seat } = newGame();
    const { advisor } = mulliganAdvisor([new Error('offline')]);
    const executor = new StubExecutor();
    const agent = new PlannedAgent({ executor, advisor });
    agent.prepare(getView(state, seat), decisionOf(state, seat), CTX);
    await ask(agent, state, seat);
    expect(executor.asked).toEqual(['mulligan']);
  });

  test('the request says when the first mulligan is free', async () => {
    const { state, seat } = newGame();
    const { advisor, requests } = mulliganAdvisor([keep()]);
    const agent = new PlannedAgent({
      executor: new StubExecutor(),
      advisor,
      mulliganRules: { freeFirst: true },
    });
    await ask(agent, state, seat);
    expect(requests[0]).toMatchObject({ freeFirstMulligan: true, bottomAfterNext: 0 });
  });

  test.each([
    ['a wrong bottom count', keep((r) => [r.hand[0]?.id ?? ''])],
    ['an id outside the hand', keep(() => ['o99999'])],
    ['a planner error', new Error('boom') as Answer],
  ])('%s falls back to the executor', async (_name, answer) => {
    // A first mulligan with no free one: a keep puts one card on the bottom, so a bottom of the wrong size fails.
    const start = newGame();
    const seat = start.seat;
    const state =
      _name === 'a wrong bottom count'
        ? mulligan(mulligan(start.state, seat), seat)
        : start.state;
    const { advisor } = mulliganAdvisor([answer]);
    const executor = new StubExecutor();
    const agent = new PlannedAgent({ executor, advisor });
    await ask(agent, state, seat);
    expect(executor.asked).toEqual(['mulligan']);
    expect(agent.drainNotes()).toContainEqual(expect.objectContaining({ kind: 'fallback' }));
  });

  test('a disagreement on the bottom cards is recorded with the card names', async () => {
    const start = newGame();
    const seat = start.seat;
    const state = mulligan(start.state, seat);
    const { advisor, requests } = mulliganAdvisor([keep((r) => [r.hand[6]?.id ?? ''])]);
    // The shadow keeps too, but would put the first card on the bottom.
    const shadow = fixedAgent((d) =>
      d.kind === 'mulliganBottom'
        ? { kind: 'chooseCards', objects: [d.hand[0] as never] }
        : { kind: 'keepHand' },
    );
    const agent = new PlannedAgent({ executor: new StubExecutor(), advisor, shadow });
    await ask(agent, state, seat);
    const kept = act(state, seat, { kind: 'keepHand' });
    await ask(agent, kept, seat);
    expect(agent.shadowCounts.agreements).toBe(1);
    const [entry] = agent.drainShadow();
    const hand = requests[0]?.hand ?? [];
    const mine = hand[6];
    const theirs = hand[0];
    expect(entry).toMatchObject({
      decision: 'mulliganBottom',
      claude: { kind: 'chooseCards', objects: [mine?.id] },
      heuristic: { kind: 'chooseCards', objects: [theirs?.id] },
      planStep: { decision: 'keep', bottom: [mine?.id] },
      rationale: 'two lands and a curve',
    });
    expect(entry?.names).toMatchObject({
      [mine?.id ?? '']: mine?.name,
      [theirs?.id ?? '']: theirs?.name,
    });
  });
});
