// CasualAgent answers "Choose a card name" as a spell resolves (CR 201.4, 608.2d; Predict): the name most of its own cards have, which the engine lists first, so the likeliest top card of its
// library. The answer is one the engine accepts. The spell is SYNTHETIC (the shape of the engine's fixture builder, which is not part of the public API); the other cards are real fixtures.
import {
  applyAction,
  type CardDefinition,
  type ChooseOptionDecision,
} from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent } from '../src/index';
import { CTX } from './helpers';

const SPELL: CardDefinition = {
  oracleId: null,
  name: 'SYNTHETIC AI Prediction',
  layout: 'normal',
  faces: [
    {
      name: 'SYNTHETIC AI Prediction',
      manaCost: ['U'],
      supertypes: [],
      types: ['instant'],
      subtypes: [],
      colors: ['U'],
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      oracleText:
        'Choose a card name, then mill a card. If a card with the chosen name was milled this way, you draw two cards. Otherwise, you draw a card.',
      abilities: [],
      spell: {
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'chooseCardName' },
            { kind: 'mill', player: { kind: 'you' }, count: 1 },
            {
              kind: 'conditional',
              condition: {
                kind: 'objectMatches',
                of: { kind: 'moved' },
                filter: { chosenName: true },
                any: true,
              },
              effect: { kind: 'draw', player: { kind: 'you' }, count: 2 },
              else: { kind: 'draw', player: { kind: 'you' }, count: 1 },
            },
          ],
        },
      },
    },
  ],
  colorIdentity: ['U'],
  support: 'supported',
};

describe('the card name CasualAgent chooses', () => {
  test('the name most of its own cards have; the guess right, it draws two', async () => {
    const g = scenario()
      .define(SPELL)
      .seat(0)
      .hand(SPELL.name)
      .battlefield('Island')
      .library('Island', 'Island', 'Grizzly Bears', 'Island')
      .seat(1)
      .library('Sol Ring', 'Sol Ring', 'Sol Ring', 'Sol Ring', 'Sol Ring')
      .build();
    g.act(0).cast(SPELL.name, { pay: true });
    g.passAll();
    g.expect.pending('chooseOption', 0);
    const view = g.view(0);
    if (view.pending === null) throw new Error('the seat does not see its decision');
    const action = await new CasualAgent({ seed: 1 }).decide(view, view.pending, CTX);
    if (action.kind !== 'chooseOption')
      throw new Error(`expected chooseOption, got ${action.kind}`);
    expect((g.state.pending as ChooseOptionDecision).purpose).toBe('resolvingCardName');
    expect(action.option).toBe('Island');
    expect(applyAction(g.state, 0, action).ok).toBe(true);
    g.choose(0, action);
    g.passAll();
    g.expect.handSize(0, 2);
  });
});
