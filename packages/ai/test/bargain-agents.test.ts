// The agents and bargain (CR 702.166a): the Casual agent sacrifices the artifact it values least, finds the best card it may then cast for free (CR 608.2g) and casts it; every agent's
// action is one the engine accepts. The search spell and the creatures are SYNTHETIC.
import { applyAction, type CardDefinition } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { type Agent, CasualAgent, HeuristicAgent, RandomLegalAgent } from '../src/index';
import { ctxFor } from './heuristic-helpers';

const SEARCH = 'SYNTHETIC Bargain Search';
const SMALL = 'SYNTHETIC Small Beast';
const MIDDLE = 'SYNTHETIC Middle Beast';
const LARGE = 'SYNTHETIC Large Beast';
const TRINKET = 'SYNTHETIC Trinket';

function card(
  name: string,
  manaCost: readonly string[],
  types: 'sorcery' | 'creature' | 'artifact',
  extra: Partial<CardDefinition['faces'][number]> = {},
): CardDefinition {
  return {
    oracleId: null,
    name,
    layout: 'normal',
    colorIdentity: [],
    support: 'supported',
    faces: [
      {
        name,
        manaCost,
        types: [types],
        supertypes: [],
        subtypes: [],
        colors: [],
        power: types === 'creature' ? manaCost.length : null,
        toughness: types === 'creature' ? manaCost.length : null,
        loyalty: null,
        defense: null,
        oracleText: '',
        abilities: [],
        spell: null,
        ...extra,
      },
    ],
  } as CardDefinition;
}

const search = card(SEARCH, ['1'], 'sorcery', {
  oracleText: "you may cast the exiled card if that spell's mana value is 4 or less.",
  additionalCosts: [{ kind: 'sacrifice', what: { types: ['artifact'] }, bargain: true }],
  spell: {
    effect: {
      kind: 'sequence',
      effects: [
        {
          kind: 'search',
          player: { kind: 'you' },
          filter: {},
          max: 1,
          destinations: [{ zone: 'exile', unrevealed: true, count: 1 }],
          reveal: false,
          shuffle: true,
        },
        {
          kind: 'conditional',
          condition: { kind: 'additionalCostPaid' },
          effect: {
            kind: 'castFree',
            objects: { kind: 'moved' },
            filter: { manaValueAtMost: 4 },
          },
        },
        { kind: 'moveToZone', objects: { kind: 'moved' }, to: 'hand' },
      ],
    },
  },
});

function game(): ScenarioGame {
  return scenario({ seats: 3 })
    .define(search)
    .define(card(SMALL, ['1'], 'creature'))
    .define(card(MIDDLE, ['1', '1', '1'], 'creature'))
    .define(card(LARGE, ['1', '1', '1', '1', '1'], 'creature'))
    .define(card(TRINKET, ['1'], 'artifact'))
    .seat(0)
    .hand(SEARCH)
    .library(SMALL, LARGE, MIDDLE, 'Island')
    .battlefield(TRINKET, 'Island')
    .seat(1)
    .library('Island', { count: 4 })
    .seat(2)
    .library('Island', { count: 4 })
    .at('precombatMain', { active: 0 })
    .build();
}

/** Lets `agent` answer every decision until the search spell has left the stack. */
async function play(g: ScenarioGame, agent: Agent): Promise<void> {
  g.act(0).cast(SEARCH);
  for (let i = 0; i < 40 && g.state.pending !== null; i += 1) {
    if (g.state.stack.length === 0) return;
    const d = g.state.pending;
    const action = await agent.decide(g.view(d.seat), d, ctxFor(g));
    expect(applyAction(g.state, d.seat, action).ok).toBe(true);
    g.choose(d.seat, action);
  }
}

describe('bargain', () => {
  test('casual bargains, finds the best card it may cast and casts it', async () => {
    const g = game();
    await play(g, new CasualAgent({ seed: 1 }));
    g.expect.zone(TRINKET, 'graveyard', { seat: 0 });
    g.expect.zone(MIDDLE, 'battlefield', { seat: 0 });
  });

  test('random and heuristic answer only what the engine accepts', async () => {
    for (let seed = 1; seed <= 8; seed += 1) {
      await play(game(), new RandomLegalAgent({ seed }));
    }
    await play(game(), new HeuristicAgent({ seed: 1 }));
  });
});
