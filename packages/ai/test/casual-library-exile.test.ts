// The computer players with the spells that exile their own library (CR 701.13): casting and naming for "until you reveal a card with the chosen name", and taking or passing the card that
// "exile the top card ... you may put that card into your hand" exiles. The spells are SYNTHETIC; every answer must be one the engine accepts.
import { applyAction, type CardDefinition, type Effect } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent, RandomLegalAgent } from '../src/index';
import { CTX } from './helpers';

const spell = (name: string, oracleText: string, effect: Effect): CardDefinition => ({
  oracleId: null,
  name,
  layout: 'normal',
  faces: [
    {
      name,
      manaCost: ['B'],
      supertypes: [],
      types: ['instant'],
      subtypes: [],
      colors: ['B'],
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      oracleText,
      abilities: [],
      spell: { effect },
    },
  ],
  colorIdentity: ['B'],
  support: 'supported',
});

const SEARCH = spell(
  'SYNTHETIC AI Name Search',
  'Choose a card name. Reveal cards from the top of your library until you reveal a card with the chosen name. Put that card into your hand and exile all other cards revealed this way.',
  {
    kind: 'sequence',
    effects: [
      { kind: 'chooseCardName' },
      { kind: 'revealUntil', filter: { chosenName: true }, put: 'hand', rest: 'exile' },
    ],
  },
);
const PACT = spell(
  'SYNTHETIC AI Pact',
  'Exile the top card of your library. You may put that card into your hand unless it has the same name as another card exiled this way. Repeat this process.',
  { kind: 'exileTopOrTake' },
);

const many = (name: string, n: number): string[] => Array.from({ length: n }, () => name);

async function answer(g: ScenarioGame, agent: CasualAgent | RandomLegalAgent): Promise<void> {
  const view = g.view(0);
  if (view.pending === null) throw new Error('no decision');
  const action = await agent.decide(view, view.pending, CTX);
  expect(applyAction(g.state, 0, action).ok).toBe(true);
  g.choose(0, action);
}

describe('the spell that searches by name', () => {
  const game = (lands: string[], library = 40) =>
    scenario()
      .define(SEARCH)
      .seat(0)
      .hand(SEARCH.name)
      .battlefield(...lands)
      .library('Grizzly Bears', 'Sol Ring', ...many('Swamp', library))
      .seat(1)
      .library('Island')
      .build();
  const cast = async (g: ScenarioGame) => {
    const view = g.view(0);
    if (view.pending === null) throw new Error('no decision');
    return new CasualAgent({ seed: 1 }).decide(view, view.pending, CTX);
  };

  test('is cast for a land it needs, and names the basic land, which is found', async () => {
    const g = game(['Swamp']);
    expect((await cast(g)).kind).not.toBe('pass');
    g.act(0).cast(SEARCH.name, { pay: true });
    g.passAll();
    await answer(g, new CasualAgent({ seed: 1 }));
    g.expect.handSize(0, 1);
    expect(g.state.exile).toHaveLength(2);
  });

  test('is held with enough lands or a thin library', async () => {
    expect((await cast(game(['Swamp', 'Swamp', 'Swamp', 'Swamp']))).kind).toBe('pass');
    expect((await cast(game(['Swamp'], 5))).kind).toBe('pass');
  });

  test('the random agent names a card the engine accepts', async () => {
    const g = game(['Swamp']);
    g.act(0).cast(SEARCH.name, { pay: true });
    g.passAll();
    await answer(g, new RandomLegalAgent({ seed: 3 }));
  });
});

describe('the exiled card that may be taken', () => {
  const game = (top: string, lands: string[]) => {
    const g = scenario()
      .define(PACT)
      .seat(0)
      .hand(PACT.name)
      .battlefield(...lands)
      .library(top, 'Lightning Bolt', 'Sol Ring', 'Island', 'Forest')
      .seat(1)
      .library('Island')
      .build();
    g.act(0).cast(PACT.name, { pay: true });
    g.passAll();
    return g;
  };

  test('a spell is taken when lands are not wanted', async () => {
    const g = game('Grizzly Bears', ['Swamp', 'Swamp', 'Swamp', 'Swamp']);
    await answer(g, new CasualAgent({ seed: 1 }));
    g.expect.handSize(0, 1);
  });

  test('it passes a spell while it needs a land, but never far into the library', async () => {
    const g = game('Grizzly Bears', ['Swamp']);
    let asked = 0;
    while (g.state.pending?.kind === 'confirmOptional') {
      await answer(g, new CasualAgent({ seed: 1 }));
      asked += 1;
    }
    expect(asked).toBeLessThanOrEqual(3);
    g.expect.handSize(0, 1);
  });

  test('the random agent finishes the loop with accepted answers', async () => {
    const g = game('Swamp', ['Swamp']);
    const agent = new RandomLegalAgent({ seed: 5 });
    while (g.state.pending?.kind === 'confirmOptional') await answer(g, agent);
    expect(g.state.resolution).toBeNull();
  });
});
