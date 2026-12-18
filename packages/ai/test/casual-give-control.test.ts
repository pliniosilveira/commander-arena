// The "you may" of a permanent that hands itself to the attacking player to attack with (Tahngarth, First Mate; CR 508.4, 613.1b), asked of the CasualAgent and the HeuristicAgent on real
// engine states built with the scenario DSL. The card is SYNTHETIC (invented here, with the abilities the real card lowers to). Without a guard the agent accepted any "you may" that
// names no price, and so gave its own creature to an opponent who then attacked the agent with it. It accepts only when the permanent will hit a third player, and then chooses that
// player, never itself. The seats are numbered 0 (the agent, owner), 1 (the attacker), 2 and 3.
import type { Ability, Action, CardDefinition } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent, HeuristicAgent } from '../src/index';
import { CTX } from './helpers';

const NAME = 'SYNTHETIC Lent Minotaur';
const BEARS = 'Grizzly Bears';
const FILLER = Array.from({ length: 12 }, () => 'Plains');

const HAND_OVER: Ability = {
  kind: 'triggered',
  trigger: { kind: 'attackBatch', who: 'opponent', atLeast: 1 },
  effect: {
    kind: 'sequence',
    effects: [
      {
        kind: 'may',
        effect: {
          kind: 'gainControl',
          objects: { kind: 'this' },
          player: { kind: 'triggerPlayer' },
          duration: 'untilEndOfCombat',
        },
      },
      {
        kind: 'conditional',
        condition: { kind: 'didPrevious' },
        effect: { kind: 'enterAttacking', objects: { kind: 'this' }, amongAttacked: true },
      },
    ],
  },
  interveningIf: { kind: 'thisMatches', filter: { tapped: true } },
} as Ability;

/** SYNTHETIC: "Whenever an opponent attacks with one or more creatures, if this is tapped, you may have that opponent gain control of this until end of combat. If you do, ..." */
const MINOTAUR: CardDefinition = {
  oracleId: null,
  name: NAME,
  layout: 'normal',
  faces: [
    {
      name: NAME,
      manaCost: ['2', 'R', 'G'],
      supertypes: [],
      types: ['creature'],
      subtypes: ['Minotaur'],
      colors: ['R', 'G'],
      power: 5,
      toughness: 5,
      loyalty: null,
      defense: null,
      oracleText: 'SYNTHETIC. Test only.',
      abilities: [HAND_OVER],
      spell: null,
    },
  ],
  colorIdentity: ['R', 'G'],
  support: 'supported',
};

/** Seat 1 attacks with Bears at each seat of `targets`; the agent (seat 0) is asked whether to hand over its tapped creature. */
function asked(seats: 2 | 3 | 4, targets: readonly number[]): ScenarioGame {
  const b = scenario({ seats }).define(MINOTAUR);
  for (let s = 0; s < seats; s += 1) b.seat(s).library(...FILLER);
  b.seat(0).battlefield(NAME, { label: 'tah', tapped: true });
  for (let i = 0; i < targets.length; i += 1) b.seat(1).battlefield(BEARS, { label: `b${i}` });
  const g = b.at('precombatMain', { active: 1, turn: 3 }).build();
  g.advanceTo('declareAttackers', { attack: false });
  g.act(1).declareAttackers(
    targets.map((seat, i) => ({ attacker: `b${i}`, target: { player: seat } })),
  );
  g.passAll();
  return g;
}

async function decide(g: ScenarioGame, agent: CasualAgent | HeuristicAgent): Promise<Action> {
  const view = g.view(0);
  if (view.pending === null) throw new Error('the seat does not see its decision');
  return agent.decide(view, view.pending, CTX);
}

const AGENTS = [
  ['casual', () => new CasualAgent({ seed: 1 })],
  ['heuristic', () => new HeuristicAgent({ seed: 1 })],
] as const;

describe.each(AGENTS)(
  'the %s agent and a creature that can be handed to the attacker',
  (_n, make) => {
    test('with one opponent, who attacks the agent, it declines', async () => {
      const g = asked(2, [0]);
      g.expect.pending('confirmOptional', 0);
      expect(await decide(g, make())).toEqual({ kind: 'declineOptional' });
    });

    test('with three seats and the attacker at the agent alone, it declines', async () => {
      const g = asked(3, [0]);
      g.expect.pending('confirmOptional', 0);
      expect(await decide(g, make())).toEqual({ kind: 'declineOptional' });
    });

    test('with three seats and the attacker at a third player alone, it accepts', async () => {
      const g = asked(3, [2]);
      g.expect.pending('confirmOptional', 0);
      expect(await decide(g, make())).toEqual({ kind: 'acceptOptional' });
    });

    test('with the agent and a third player both attacked, it accepts and sends it at the third player', async () => {
      const g = asked(4, [0, 3]);
      g.expect.pending('confirmOptional', 0);
      const agent = make();
      expect(await decide(g, agent)).toEqual({ kind: 'acceptOptional' });
      g.act(0).accept();
      const view = g.view(0);
      if (view.pending?.kind !== 'chooseOption')
        throw new Error('expected the choice of what to attack');
      const answer = await agent.decide(view, view.pending, CTX);
      expect(answer).toEqual({ kind: 'chooseOption', option: 'player:3' });
      g.choose(answer);
      g.expect.combat({
        targets: [
          { attacker: 'b0', target: { player: 0 } },
          { attacker: 'b1', target: { player: 3 } },
          { attacker: 'tah', target: { player: 3 } },
        ],
      });
    });
  },
);
