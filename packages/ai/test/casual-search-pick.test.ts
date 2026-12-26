// The computer players as the opponent who picks among the cards another player's search found (CR 701.23, 608.2d): the best ones go to the graveyard.
// SYNTHETIC: the spell and the library cards are written as the engine's AST.
import { applyAction, type CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { type Agent, CasualAgent, HeuristicAgent, RandomLegalAgent } from '../src/index';
import { CTX } from './helpers';

const card = (name: string, manaValue: number, spell?: object): CardDefinition => ({
  oracleId: null,
  name,
  layout: 'normal',
  faces: [
    {
      name,
      manaCost: [String(manaValue)],
      supertypes: [],
      types: ['sorcery'],
      subtypes: [],
      colors: [],
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      oracleText: 'SYNTHETIC spell.',
      abilities: [],
      spell: (spell ?? { effect: { kind: 'draw', player: { kind: 'you' }, count: 1 } }) as never,
    },
  ],
  colorIdentity: [],
  support: 'supported',
});

const SPELL = card('SYNTHETIC AI Gifts', 1, {
  targets: [{ id: 't0', what: { kind: 'player', filter: 'opponent' } }],
  effect: {
    kind: 'search',
    player: { kind: 'you' },
    filter: {},
    max: 4,
    differentNames: true,
    opponentPicks: { chooser: { kind: 'target', id: 't0' } },
    destinations: [
      { zone: 'graveyard', count: 2 },
      { zone: 'hand', count: 'rest' },
    ],
    reveal: true,
    shuffle: true,
  },
});
const CARDS = [1, 5, 3, 7].map((mv) => card(`SYNTHETIC Card ${mv}`, mv));

function asked() {
  let builder = scenario({ seats: 3 }).define(SPELL);
  for (const c of CARDS) builder = builder.define(c);
  const g = builder
    .seat(0)
    .hand(SPELL.name)
    .battlefield('Plains')
    .library(...CARDS.map((c) => c.name))
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
  g.act(0).cast(SPELL.name, { targets: [{ player: 1 }], pay: true });
  g.passAll();
  g.act(0).chooseCards(...CARDS.map((c) => c.name));
  return g;
}

const agents: readonly (readonly [string, () => Agent])[] = [
  ['casual', () => new CasualAgent({ seed: 1 })],
  ['heuristic', () => new HeuristicAgent({ seed: 1 })],
  ['random', () => new RandomLegalAgent({ seed: 1 })],
];

describe('picking among another player’s search', () => {
  test.each(agents)(
    '%s gives a legal answer, the computer players the best cards',
    async (n, a) => {
      const g = asked();
      const view = g.view(1);
      if (view.pending === null) throw new Error('the seat does not see its decision');
      const action = await a().decide(view, view.pending, CTX);
      const result = applyAction(g.state, 1, action);
      expect(result.ok, JSON.stringify(action)).toBe(true);
      if (n === 'random' || !result.ok) return;
      const names = (result.state.seats[0]?.graveyard ?? []).map((id) => {
        const cardId = result.state.objects[id]?.card;
        const found = cardId ? result.state.cards[cardId] : undefined;
        return result.state.definitions[found?.definition ?? -1]?.name ?? '';
      });
      expect(names).toContain('SYNTHETIC Card 7');
      expect(names).toContain('SYNTHETIC Card 5');
    },
  );
});
