// The agents and an exchange of control of a spell (Sudden Substitution, CR 701.12a-b, 115.7d): "Exchange control of target noncreature spell and target creature. Then the spell's
// controller may choose new targets for it." The Casual agent casts it only in response to an opponent's noncreature spell, when it has a creature to give; aims it at that spell and
// its least valuable creature; and aims the spell it gained at the opponent's side (a stolen removal spell that was aimed at its own creature is moved). Every agent's answer is one
// the engine accepts. The cards are SYNTHETIC.
import { applyAction } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { worthCasting } from '../src/casual-priority';
import { CasualAgent, GreedyAgent, HeuristicAgent, RandomLegalAgent } from '../src/index';
import { answer, expectLegal } from './casual-helpers';
import { MAIM, maim, SUB, substitution } from './faceless-menace-cards';
import { ctxFor } from './heuristic-helpers';

const BEARS = 'Grizzly Bears';
const ANGEL = 'Serra Angel';
const SPIDER = 'Giant Spider';
const BOLT = 'Lightning Bolt';
const FILLER = ['Island', 'Island', 'Island', 'Island', 'Island', 'Island'] as const;
type Builder = ReturnType<typeof scenario>;

/**
 * Seat 0 (the opponent) has cast `spell` onto the stack and passed; seat 1 holds the Substitution with four Islands and `mine`; the opponent has `theirs`. Seat 1 has priority.
 */
function respond(
  spell: 'bolt' | 'maim',
  mine: readonly string[],
  theirs: readonly string[] = [SPIDER],
): ScenarioGame {
  let b: Builder = scenario({ seats: 3 })
    .define(substitution)
    .define(maim)
    .seat(0)
    .hand(spell === 'bolt' ? BOLT : MAIM)
    .battlefield(spell === 'bolt' ? 'Mountain' : 'Mountain', { count: 2 })
    .library(...FILLER);
  for (const name of theirs) b = b.battlefield(name);
  b = b
    .seat(1)
    .hand(SUB)
    .battlefield('Island', { count: 4 })
    .library(...FILLER);
  for (const name of mine) b = b.battlefield(name);
  const g = b
    .seat(2)
    .library(...FILLER)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
  if (spell === 'bolt') g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
  else g.act(0).cast(MAIM, { targets: [{ name: mine[0] ?? BEARS, seat: 1 }], pay: true });
  g.act(0).pass();
  return g;
}

describe('whether to cast an exchange of control of a spell', () => {
  test("it is worth casting onto an opponent's noncreature spell when it has a creature to give", () => {
    const g = respond('maim', [BEARS]);
    expect(g.deciding).toBe(1);
    const view = g.view(1);
    const card = view.seats.find((s) => s.id === 1)?.hand?.find((o) => o.name === SUB);
    if (card === undefined) throw new Error('no card');
    expect(worthCasting(view, card)).toBe(true);
  });

  test('it is not cast when the agent has no creature to give', () => {
    const g = respond('bolt', []);
    const view = g.view(1);
    const card = view.seats.find((s) => s.id === 1)?.hand?.find((o) => o.name === SUB);
    if (card === undefined) throw new Error('no card');
    expect(worthCasting(view, card)).toBe(false);
  });

  test('it is not cast when the top of the stack is its own spell', () => {
    const g = scenario({ seats: 2 })
      .define(substitution)
      .seat(0)
      .hand(SUB, BOLT)
      .battlefield('Island', { count: 4 })
      .battlefield('Mountain')
      .battlefield(BEARS)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    const view = g.view(0);
    const card = view.seats.find((s) => s.id === 0)?.hand?.find((o) => o.name === SUB);
    if (card === undefined) throw new Error('no card');
    expect(worthCasting(view, card)).toBe(false);
  });

  test('it is not cast with nothing on the stack', () => {
    const g = scenario({ seats: 2 })
      .define(substitution)
      .seat(0)
      .hand(SUB)
      .battlefield('Island', { count: 4 })
      .battlefield(BEARS)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    const view = g.view(0);
    const card = view.seats.find((s) => s.id === 0)?.hand?.find((o) => o.name === SUB);
    if (card === undefined) throw new Error('no card');
    expect(worthCasting(view, card)).toBe(false);
  });

  test('the Casual agent casts it in response and gives its weakest creature for the spell', async () => {
    const g = respond('maim', [ANGEL, BEARS]);
    const cast = await answer(g);
    expect(cast).toMatchObject({ kind: 'castSpell', object: g.id(SUB) });
    expectLegal(g, cast);
    g.choose(cast);
    const aim = await answer(g);
    expect(aim).toMatchObject({ kind: 'chooseTargets' });
    expect(aim).toEqual({
      kind: 'chooseTargets',
      targets: [
        { kind: 'object', id: g.id({ name: MAIM, zone: 'stack' }), specId: 's' },
        { kind: 'object', id: g.id({ name: BEARS, seat: 1 }), specId: 'c' },
      ],
    });
    expectLegal(g, aim);
  });
});

describe('the spell the agent gained', () => {
  test("a removal spell that was aimed at its own creature is moved to the opponent's creature", async () => {
    const g = respond('maim', [ANGEL, BEARS], [SPIDER]);
    g.choose(await answer(g)); // the cast
    g.choose(await answer(g)); // its targets
    g.choose(await answer(g)); // the payment
    g.passAll();
    // The exchange resolved: the agent controls the Maim and is asked for its new targets.
    const decision = g.state.pending;
    expect(decision?.kind).toBe('targets');
    expect(decision?.seat).toBe(1);
    const action = await answer(g);
    expectLegal(g, action);
    expect(g.view(1).stack.find((o) => o.name === MAIM)?.controller).toBe(1);
    expect(action.kind).toBe('chooseTargets');
    if (action.kind !== 'chooseTargets') return;
    const [target] = action.targets;
    const aimed = g
      .view(1)
      .battlefield.find((o) => target?.kind === 'object' && o.id === target.id);
    expect(aimed?.controller).not.toBe(1);
  });
});

describe('every agent answers legally', () => {
  test('the cast, the targets and the new targets of the exchange', async () => {
    const agents = [
      new RandomLegalAgent({ seed: 5 }),
      new CasualAgent({ seed: 5 }),
      new GreedyAgent({ seed: 5 }),
      new HeuristicAgent({ seed: 5 }),
    ];
    for (const agent of agents) {
      const g = respond('maim', [BEARS]);
      // The agent is offered the Substitution; whatever it does is accepted, and when it casts the Substitution it can answer its targets and new targets.
      for (let i = 0; i < 12 && g.state.pending !== null && g.state.pending.seat === 1; i += 1) {
        const view = g.view(1);
        if (view.pending === null) break;
        const action = await agent.decide(view, view.pending, ctxFor(g));
        expect(applyAction(g.state, 1, action).ok, agent.name).toBe(true);
        g.choose(action);
        if (action.kind === 'pass') break;
      }
      expect(agent.fallbacks ?? [], agent.name).toEqual([]);
    }
  });
});
