// "If ~ is your commander, choose a color before the game begins" (CR 903.4b, `purpose` 'commanderColor'): the casual and the heuristic agent take the offered color most cards of the deck have, and
// the random agent any offered one; whole games with such a commander on three seats start without a fallback. The commander is a SYNTHETIC probe built here.
import {
  applyAction,
  type CardDefinition,
  createGame,
  type DeckConfig,
  deckOf,
  getView,
  syntheticCard,
} from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { type Agent, CasualAgent, HeuristicAgent, RandomLegalAgent, runGame } from '../src/index';
import { CTX } from './helpers';

function piper(): CardDefinition {
  const base = syntheticCard('SYNTHETIC Siege of Choices');
  const face = base.faces[0];
  if (face === undefined) throw new Error('no face');
  const name = 'SYNTHETIC Color Piper';
  return {
    ...base,
    name,
    colorIdentity: [],
    faces: [
      {
        ...face,
        name,
        manaCost: ['3'],
        supertypes: ['legendary'],
        types: ['creature'],
        subtypes: ['Shapeshifter'],
        colors: [],
        power: 3,
        toughness: 3,
        oracleText:
          'If this creature is your commander, choose a color before the game begins. This creature is the chosen color.',
        abilities: [{ kind: 'static', static: { kind: 'chosenCommanderColor' } }],
      },
    ],
  };
}

const deck = (...lands: [string, number][]): DeckConfig => ({
  cards: [piper(), ...deckOf(lands)],
  commanders: [0],
});
const PLAIN: DeckConfig = {
  cards: deckOf([
    ['Isamaru, Hound of Konda', 1],
    ['Plains', 99],
  ]),
  commanders: [0],
};

async function answer(agent: Agent, config: DeckConfig): Promise<string> {
  const { state } = createGame({ seed: 7, decks: [config, PLAIN, PLAIN] });
  const d = state.pending;
  if (d?.kind !== 'chooseOption' || d.purpose !== 'commanderColor') throw new Error('no question');
  const action = await agent.decide(getView(state, 0), d, CTX);
  if (action.kind !== 'chooseOption') throw new Error('not an answer');
  expect(applyAction(state, 0, action).ok).toBe(true);
  expect(agent.fallbacks ?? []).toEqual([]);
  return action.option;
}

describe.each([
  ['casual', (seed: number): Agent => new CasualAgent({ seed })],
  ['heuristic', (seed: number): Agent => new HeuristicAgent({ seed })],
])('the %s agent', (_name, make) => {
  test('chooses the color the deck needs', async () => {
    expect(await answer(make(1), deck(['Forest', 99]))).toBe('G');
  });

  test('takes the color most cards have when more than one is offered', async () => {
    // No color makes this deck legal, so all five are offered; most of its cards are red.
    expect(await answer(make(1), deck(['Forest', 40], ['Mountain', 59]))).toBe('R');
  });

  test('takes an offered color for a colorless deck', async () => {
    expect(['W', 'U', 'B', 'R', 'G']).toContain(await answer(make(1), deck(['Sol Ring', 99])));
  });
});

test('the random agent takes any color offered', async () => {
  const seen = new Set<string>();
  for (let seed = 1; seed <= 40; seed += 1) {
    seen.add(await answer(new RandomLegalAgent({ seed }), deck(['Sol Ring', 99])));
  }
  expect(seen.size).toBe(5);
  expect(await answer(new RandomLegalAgent({ seed: 1 }), deck(['Island', 99]))).toBe('U');
});

test('three agents start a game with the question on two seats, without a fallback', async () => {
  const result = await runGame(
    { seed: 5, decks: [deck(['Forest', 99]), PLAIN, deck(['Swamp', 99])] },
    [
      new CasualAgent({ seed: 1 }),
      new RandomLegalAgent({ seed: 2 }),
      new HeuristicAgent({ seed: 3 }),
    ],
    { maxTurns: 4, maxActions: 200 },
  );
  expect(result.agentErrors).toEqual([]);
  const colors = Object.values(result.state.cards).flatMap((c) => c.chosenColor ?? []);
  expect(colors.sort()).toEqual(['B', 'G']);
});
