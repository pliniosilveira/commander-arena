// The AI's answers to Order of Succession's choices and Lim-Dûl's Vault's piles (CR 101.4, 119.4). The spells are SYNTHETIC (written as the engine's AST, with the words the agent
// reads); the engine's own validation judges every answer.
import {
  type Action,
  applyAction,
  type CardDefinition,
  type Effect,
  type GameState,
  getView,
} from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent } from '../src/index';
import { CTX } from './helpers';

function card(name: string, extra: Partial<CardDefinition['faces'][number]>): CardDefinition {
  return {
    oracleId: null,
    name,
    layout: 'normal',
    faces: [
      {
        name,
        manaCost: ['U'],
        supertypes: [],
        types: ['sorcery'],
        subtypes: [],
        colors: ['U'],
        power: null,
        toughness: null,
        loyalty: null,
        defense: null,
        oracleText: name,
        abilities: [],
        spell: null,
        ...extra,
      },
    ],
    colorIdentity: ['U'],
    support: 'supported',
  };
}

const way = (direction: 'left' | 'right'): { label: string; effect: Effect } => ({
  label: direction,
  effect: {
    kind: 'eachPlayerChoosesFromNext',
    filter: { zone: 'battlefield', types: ['creature'] },
    direction,
  },
});
const ORDER = card('SYNTHETIC AI Succession', {
  oracleText:
    'Choose left or right. Starting with you and proceeding in the chosen direction, each player chooses a creature controlled by the next player in that direction.',
  spell: { effect: { kind: 'chooseOne', options: [way('left'), way('right')] } },
});
const VAULT = card('SYNTHETIC AI Vault', {
  spell: { effect: { kind: 'lookPayLifeRedraw', count: 3, life: 1 } },
});
const body = (name: string, power: number): CardDefinition =>
  card(name, { types: ['creature'], power, toughness: power });
const COSTLY = card('SYNTHETIC AI Costly', {
  manaCost: ['9'],
  types: ['creature'],
  power: 1,
  toughness: 1,
});
const SMALL = body('SYNTHETIC AI Small', 1);
const BIG = body('SYNTHETIC AI Big', 6);

/** The agent answers decisions while the spell is on the stack; returns the state and the answers. */
async function answerAll(g: ScenarioGame): Promise<{ state: GameState; answers: Action[] }> {
  const agent = new CasualAgent({ seed: 1 });
  let state = g.state;
  const answers: Action[] = [];
  while (state.stack.length > 0 && state.pending !== null && state.pending.kind !== 'priority') {
    const seat = state.pending.seat;
    const view = getView(state, seat);
    if (view.pending === null) throw new Error('no decision');
    const action = await agent.decide(view, view.pending, CTX);
    const result = applyAction(state, seat, action);
    if (!result.ok) throw new Error(JSON.stringify(result.error));
    state = result.state;
    answers.push(action);
  }
  return { state, answers };
}

describe('Order of Succession', () => {
  test('the direction with the better creature next, and the creature it gains is that one', async () => {
    let b = scenario({ seats: 3 }).define(ORDER).define(SMALL).define(BIG);
    b = b.seat(0).hand(ORDER.name).battlefield('Island').battlefield(SMALL.name);
    b = b.seat(1).battlefield(SMALL.name);
    b = b.seat(2).battlefield(BIG.name).battlefield(SMALL.name);
    const g = b.at('precombatMain', { active: 0 }).build();
    g.act(0).cast(ORDER.name, { pay: true });
    g.passAll();
    const { state } = await answerAll(g);
    const big = getView(state, 0).battlefield.find((o) => o.id === g.id(BIG.name));
    expect(big?.controller).toBe(0);
  });
});

describe("Lim-Dûl's Vault", () => {
  const look = async (life: number, top: readonly string[]) => {
    const g = scenario()
      .define(VAULT)
      .define(COSTLY)
      .seat(0)
      .life(life)
      .hand(VAULT.name)
      .battlefield('Island')
      .library(...top, 'Island', 'Island', 'Island', 'Island', 'Island')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(VAULT.name, { pay: true });
    g.passAll();
    return (await answerAll(g)).answers;
  };

  test('with life to spare and nothing castable on top, it pays for the next cards', async () => {
    const [first] = await look(20, [COSTLY.name, COSTLY.name, COSTLY.name]);
    expect(first).toMatchObject({ kind: 'arrangeCards', top: [] });
  });

  test('with little life it keeps what it sees', async () => {
    const [first] = await look(5, [COSTLY.name, COSTLY.name, COSTLY.name]);
    expect(first).toMatchObject({ kind: 'arrangeCards', other: [] });
  });
});
