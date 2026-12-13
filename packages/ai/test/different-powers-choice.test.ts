// The AI's answers to "choose any number of creatures with different powers" (Sigarda's Vanguard) and "for each different power, choose a creature with that power; destroy the rest"
// (Celestial Judgment, CR 208.1, 608.2d): the decision carries the power of each creature offered, and the engine's own validation is the judge of every answer. The spells are SYNTHETIC;
// the creatures are real fixtures.
import {
  applyAction,
  type CardDefinition,
  type ChoosePermanentDecision,
  type Effect,
  type ObjectId,
} from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent, GreedyAgent, HeuristicAgent, RandomLegalAgent } from '../src/index';
import { CTX } from './helpers';

function sorcery(name: string, effect: Effect): CardDefinition {
  return {
    oracleId: null,
    name,
    layout: 'normal',
    faces: [
      {
        name,
        manaCost: ['1'],
        supertypes: [],
        types: ['sorcery'],
        subtypes: [],
        colors: [],
        power: null,
        toughness: null,
        loyalty: null,
        defense: null,
        oracleText: 'test',
        abilities: [],
        spell: { effect },
      },
    ],
    colorIdentity: [],
    support: 'supported',
  };
}

const ANY = sorcery('SYNTHETIC AI Choose Any', {
  kind: 'sequence',
  effects: [
    {
      kind: 'chooseObjects',
      id: 'c',
      filter: { types: ['creature'] },
      count: 1,
      anyNumber: true,
      differentPowers: true,
    },
    {
      kind: 'grantKeyword',
      objects: { kind: 'chosen', id: 'c' },
      keyword: { kind: 'doubleStrike' },
      duration: 'untilEndOfTurn',
    },
  ],
});
const JUDGMENT = sorcery('SYNTHETIC AI Judgment', {
  kind: 'sequence',
  effects: [
    {
      kind: 'chooseObjects',
      id: 'c',
      filter: { types: ['creature'] },
      count: 1,
      exactly: true,
      differentPowers: true,
    },
    {
      kind: 'destroy',
      objects: {
        kind: 'each',
        filter: { types: ['creature'] },
        except: { kind: 'chosen', id: 'c' },
      },
    },
  ],
});

// Powers: Bears 2, Elves 1, Serra 4 (the agent's); Isamaru 2, Typhoid Rats 1, Yargle 9, Wall of Stone 0 (the opponents').
function resolving(spell: CardDefinition): ScenarioGame {
  const g = scenario({ seats: 3 })
    .define(spell)
    .seat(0)
    .library('Swamp', 'Swamp', 'Swamp')
    .hand(spell.name)
    .battlefield('Swamp', 'Grizzly Bears', 'Llanowar Elves', 'Serra Angel')
    .seat(1)
    .library('Swamp')
    .battlefield('Isamaru, Hound of Konda', 'Typhoid Rats')
    .seat(2)
    .library('Swamp')
    .battlefield('Yargle, Glutton of Urborg', 'Wall of Stone')
    .at('precombatMain', { active: 0, turn: 1 })
    .build();
  g.act(0).cast(spell.name, { pay: true });
  g.passAll();
  return g;
}

function decisionOf(g: ScenarioGame): ChoosePermanentDecision {
  const d = g.state.pending;
  if (d?.kind !== 'choosePermanent') throw new Error(`expected choosePermanent, got ${d?.kind}`);
  return d;
}

describe.each([
  ['any number', ANY],
  ['one of each power', JUDGMENT],
])('RandomLegalAgent, %s', (_label, spell) => {
  test('60 seeds: every answer is accepted by the engine', async () => {
    const g = resolving(spell);
    const d = decisionOf(g);
    const view = g.view(0);
    for (let seed = 1; seed <= 60; seed += 1) {
      const agent = new RandomLegalAgent({ seed });
      const action = await agent.decide(view, d, CTX);
      expect(action.kind, `seed ${seed}`).toBe('choosePermanents');
      expect(applyAction(g.state, 0, action).ok, `seed ${seed}`).toBe(true);
      expect(agent.fallbacks, `seed ${seed}`).toHaveLength(0);
    }
  });
});

describe.each([
  ['CasualAgent', () => new CasualAgent({ seed: 1 })],
  ['GreedyAgent', () => new GreedyAgent({ seed: 1 })],
  ['HeuristicAgent', () => new HeuristicAgent({ seed: 1 })],
])('%s', (_name, make) => {
  test('"any number": its own creatures only, never two with the same power', async () => {
    const g = resolving(ANY);
    const d = decisionOf(g);
    const agent = make();
    const action = await agent.decide(g.view(0), d, CTX);
    expect(action.kind).toBe('choosePermanents');
    if (action.kind !== 'choosePermanents') return;
    expect(applyAction(g.state, 0, action).ok).toBe(true);
    const powers = action.objects.map((id: ObjectId) => d.distinctPowers?.[id]);
    expect(new Set(powers).size).toBe(powers.length);
    // The agent's creatures have powers 2, 1 and 4: all three are chosen, none of the opponents'.
    expect(action.objects).toHaveLength(3);
    for (const id of action.objects) expect(g.object(id).controller).toBe(0);
    expect(agent.fallbacks).toHaveLength(0);
  });

  test('"one of each power": keeps its own creatures and the weakest creature of a power only an opponent has', async () => {
    const g = resolving(JUDGMENT);
    const d = decisionOf(g);
    const agent = make();
    const action = await agent.decide(g.view(0), d, CTX);
    expect(action.kind).toBe('choosePermanents');
    if (action.kind !== 'choosePermanents') return;
    const done = applyAction(g.state, 0, action);
    expect(done.ok).toBe(true);
    // Powers 0, 1, 2, 4 and 9: one creature of each is kept, and the agent loses none of its own.
    expect(action.objects).toHaveLength(5);
    const mine = action.objects.filter((id: ObjectId) => g.object(id).controller === 0);
    expect(mine).toHaveLength(3);
    expect(agent.fallbacks).toHaveLength(0);
  });
});
