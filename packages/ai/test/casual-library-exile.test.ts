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

const RETURN: CardDefinition = {
  ...spell(
    'SYNTHETIC AI Awakening',
    'Return from your graveyard to the battlefield any number of target creature cards that each have a different mana value X or less.',
    {
      kind: 'moveToZone',
      objects: { kind: 'target', id: 't1' },
      to: 'battlefield',
      controller: 'you',
    },
  ),
};
const AWAKEN: CardDefinition = {
  ...RETURN,
  faces: RETURN.faces.map((f) => ({
    ...f,
    manaCost: ['X', 'B'],
    types: ['sorcery'],
    spell: {
      targets: [
        {
          id: 't1',
          what: {
            kind: 'object',
            filter: {
              zone: 'graveyard',
              controller: 'you',
              types: ['creature'],
              manaValueAtMost: { kind: 'x' },
            },
          },
          anyNumber: true,
          differentManaValues: true,
        },
      ],
      effect: {
        kind: 'moveToZone',
        objects: { kind: 'target', id: 't1' },
        to: 'battlefield',
        controller: 'you',
      },
      x: true,
    },
  })),
};

describe('the spell that returns creature cards with different mana values', () => {
  const game = (graveyard: string[]) =>
    scenario()
      .define(AWAKEN)
      .seat(0)
      .hand(AWAKEN.name)
      .battlefield(...many('Swamp', 4))
      .graveyard(...graveyard)
      .library('Swamp')
      .seat(1)
      .library('Island')
      .build();
  /** Answers seat 0's decisions until it only holds priority, then lets the stack resolve. */
  const run = async (g: ScenarioGame, agent: CasualAgent | RandomLegalAgent) => {
    for (let i = 0; i < 12 && g.state.pending?.seat === 0; i += 1) {
      if (i > 0 && g.state.pending.kind === 'priority') break;
      await answer(g, agent);
    }
    if (g.state.stack.length > 0) g.passAll();
  };

  test('the casual agent casts it and returns one card of each mana value', async () => {
    const g = game(['Grizzly Bears', 'Grizzly Bears', 'Llanowar Elves']);
    await run(g, new CasualAgent({ seed: 1 }));
    expect(g.state.seats[0]?.graveyard).toHaveLength(2);
    expect(g.state.battlefield).toHaveLength(6);
  });

  test('it holds it with no creature card to return', async () => {
    const g = game(['Lightning Bolt']);
    await answer(g, new CasualAgent({ seed: 1 }));
    expect(g.state.stack).toHaveLength(0);
  });

  test('the random agent only gives answers the engine accepts', async () => {
    for (let seed = 1; seed <= 20; seed += 1) {
      const g = game(['Grizzly Bears', 'Grizzly Bears', 'Llanowar Elves']);
      g.act(0).cast(AWAKEN.name).x(2);
      await run(g, new RandomLegalAgent({ seed }));
    }
  });
});

const CHEAP: CardDefinition = spell('SYNTHETIC AI Insight', 'Draw a card.', {
  kind: 'draw',
  player: { kind: 'you' },
  count: 1,
});
const TRICK: CardDefinition = spell('SYNTHETIC AI Trickery', 'Cast it.', {
  kind: 'sequence',
  effects: [
    { kind: 'exileUntilFound', players: { kind: 'you' }, filter: { notTypes: ['land'] } },
    {
      kind: 'castFree',
      objects: { kind: 'moved' },
      filter: { notTypes: ['land'] },
      player: { kind: 'you' },
    },
    {
      kind: 'moveToZone',
      objects: { kind: 'moved' },
      to: 'library',
      position: 'bottom',
      random: true,
    },
  ],
});

describe('the free cast of a card exiled from the library', () => {
  test('the computer player takes the offer with an answer the engine accepts', async () => {
    for (const agent of [new CasualAgent({ seed: 1 }), new RandomLegalAgent({ seed: 1 })]) {
      const g = scenario()
        .define(TRICK)
        .define(CHEAP)
        .seat(0)
        .hand(TRICK.name)
        .battlefield(...many('Swamp', 3))
        .library('Swamp', CHEAP.name, 'Swamp', 'Swamp')
        .seat(1)
        .library('Island')
        .build();
      g.act(0).cast(TRICK.name, { pay: true });
      g.passAll();
      expect(g.state.pending?.kind).toBe('chooseCards');
      await answer(g, agent);
      expect(g.state.exile).toHaveLength(0);
    }
  });
});
