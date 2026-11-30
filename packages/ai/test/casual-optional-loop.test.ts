// A loop that goes on only because a player keeps answering "yes" to a "you may" ends: the agent accepts the optional trigger of one
// source at most OPTIONAL_TRIGGERS_PER_TURN times in a turn, then declines (CR 104.4b, 732.4: only a loop of mandatory actions is a draw;
// CR 732.5: the player who makes the optional choice ends it). Seen in a precon game (Blowfly Infestation against Flourishing Defenses):
// thousands of cycles until the action cap. Here one SYNTHETIC enchantment makes the loop by itself: every token it makes is a creature
// that enters and triggers it again.
import type {
  CardDefinition,
  ConfirmOptionalDecision,
  GameView,
  PendingDecision,
} from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { guardOptionalTrigger, OPTIONAL_TRIGGERS_PER_TURN } from '../src/casual-optional-loop';
import { type Agent, CasualAgent, GreedyAgent, HeuristicAgent } from '../src/index';
import { CTX } from './helpers';

const LOOPER = 'SYNTHETIC Echoing Grove';
const LOOPER_CARD: CardDefinition = {
  oracleId: null,
  name: LOOPER,
  layout: 'normal',
  faces: [
    {
      name: LOOPER,
      manaCost: ['2', 'G'],
      supertypes: [],
      types: ['enchantment'],
      subtypes: [],
      colors: ['G'],
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      oracleText:
        'Whenever a creature you control enters, you may create a 1/1 green Elf Warrior creature token.',
      spell: null,
      abilities: [
        {
          kind: 'triggered',
          trigger: {
            kind: 'entersBattlefield',
            what: { types: ['creature'], controller: 'you' },
          },
          effect: {
            kind: 'createToken',
            count: 1,
            token: {
              kind: 'custom',
              definition: {
                name: 'Elf Warrior',
                manaCost: null,
                supertypes: [],
                types: ['creature'],
                subtypes: ['Elf', 'Warrior'],
                colors: ['G'],
                power: 1,
                toughness: 1,
                loyalty: null,
                defense: null,
                oracleText: '',
                abilities: [],
              },
            },
          },
          // "you may" of a whole triggered ability, as the parser writes Flourishing Defenses.
          optional: true,
        },
      ],
    },
  ],
  colorIdentity: ['G'],
  support: 'supported',
};

function loopGame() {
  return scenario()
    .define(LOOPER_CARD)
    .seat(0)
    .hand('Grizzly Bears')
    .battlefield(LOOPER, 'Forest', 'Forest')
    .library('Forest', { count: 6 })
    .seat(1)
    .library('Forest', { count: 6 })
    .at('precombatMain', { active: 0 })
    .build();
}

/** Plays the turn on: `agent` answers seat 0, seat 1 passes. Returns the tokens made and whether the turn moved on. */
async function playLoop(agent: Agent, limit: number) {
  const g = loopGame();
  g.act(0).cast('Grizzly Bears', { pay: true });
  let accepted = 0;
  let declined = 0;
  for (let step = 0; step < limit; step += 1) {
    const view: GameView = g.view(0);
    const pending: PendingDecision | null = g.state.pending;
    if (pending === null || g.state.turn.step !== 'precombatMain') break;
    if (pending.seat !== 0) {
      g.choose(pending.seat, { kind: 'pass' });
      continue;
    }
    if (view.pending === null) throw new Error('no decision for seat 0');
    // Once the stack is empty again the loop is over: seat 0 would only go on with its turn.
    if (pending.kind === 'priority' && g.state.stack.length === 0) break;
    const action = await agent.decide(view, view.pending, CTX);
    if (action.kind === 'acceptOptional') accepted += 1;
    if (action.kind === 'declineOptional') declined += 1;
    g.choose(action);
  }
  const tokens = g.find({ name: 'Elf Warrior', zone: 'battlefield' }).length;
  return { accepted, declined, tokens, stackEmpty: g.state.stack.length === 0 };
}

describe.each([
  ['CasualAgent', () => new CasualAgent({ seed: 1 })],
  ['GreedyAgent', () => new GreedyAgent({ seed: 1 })],
  ['HeuristicAgent', () => new HeuristicAgent({ seed: 1 })],
])('%s ends an optional loop of triggers', (_name, make) => {
  test(`it accepts ${OPTIONAL_TRIGGERS_PER_TURN} times, then declines and the stack empties`, async () => {
    const { accepted, declined, tokens, stackEmpty } = await playLoop(make(), 2_000);
    expect(accepted).toBe(OPTIONAL_TRIGGERS_PER_TURN);
    expect(declined).toBe(1);
    expect(tokens).toBe(OPTIONAL_TRIGGERS_PER_TURN);
    expect(stackEmpty).toBe(true);
  });
});

describe('guardOptionalTrigger', () => {
  test('a question that is not a plain optional effect of a trigger is answered as it was', () => {
    const g = loopGame();
    const view = g.view(0);
    const seen = new Set<string>();
    const accept = { kind: 'acceptOptional' } as const;
    const base = {
      kind: 'confirmOptional',
      id: 'd1',
      seat: 0,
      source: 'nowhere',
      sourceName: 'X',
      sourceOracleText: '',
    } as unknown as ConfirmOptionalDecision;
    // No ability of a permanent on the stack, a cost, a purpose: never limited.
    for (let i = 0; i < 50; i += 1) {
      expect(guardOptionalTrigger(view, base, accept, seen)).toEqual(accept);
      expect(guardOptionalTrigger(view, { ...base, purpose: 'kicker' }, accept, seen)).toEqual(
        accept,
      );
    }
    expect(seen.size).toBe(0);
    // A decline is a decline.
    expect(guardOptionalTrigger(view, base, { kind: 'declineOptional' }, seen)).toEqual({
      kind: 'declineOptional',
    });
  });
});
