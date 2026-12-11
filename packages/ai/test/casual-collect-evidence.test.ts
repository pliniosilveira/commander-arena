// CasualAgent on "As an additional cost to cast this spell, you may collect evidence 8" (CR 701.59a), on real engine states built with the scenario DSL and a SYNTHETIC card: the agent
// exiles the fewest, most expensive cards of its graveyard that reach the total mana value, and the answer is one the engine accepts and lists.
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { answer, expectLegal } from './casual-helpers';

const STUDY = 'SYNTHETIC Evidence Study';
const ANGEL = 'Serra Angel'; // mana value 5
const SPIDER = 'Giant Spider'; // mana value 4
const BEARS = 'Grizzly Bears'; // mana value 2
const ELVES = 'Llanowar Elves'; // mana value 1
const LIBRARY = Array.from({ length: 6 }, () => 'Plains');

const study = {
  oracleId: null,
  name: STUDY,
  layout: 'normal',
  support: 'supported',
  colorIdentity: ['G'],
  faces: [
    {
      name: STUDY,
      manaCost: ['G'],
      supertypes: [],
      types: ['sorcery'],
      subtypes: [],
      colors: ['G'],
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      oracleText: 'SYNTHETIC',
      abilities: [],
      additionalCosts: [{ kind: 'collectEvidence', amount: 8, optional: true }],
      spell: { effect: { kind: 'draw', player: { kind: 'you' }, count: 1 } },
    },
  ],
} as CardDefinition;

describe('the optional collect evidence of a spell’s additional cost', () => {
  const game = (...graveyard: readonly string[]) =>
    scenario()
      .define(study)
      .seat(0)
      .hand(STUDY)
      .graveyard(...graveyard)
      .library(...LIBRARY)
      .battlefield('Forest')
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('the agent exiles the most expensive cards that reach 8, and none that are unneeded', async () => {
    const g = game(ELVES, BEARS, SPIDER, ANGEL);
    g.act(0).cast(STUDY, { pay: true });
    g.expect.pending('chooseCards', 0);
    const action = await answer(g);
    // 5 + 4 reaches 9 and needs neither the 2 nor the 1.
    if (action.kind !== 'chooseCards') throw new Error('expected chooseCards');
    expect([...action.objects].sort()).toEqual([g.id(SPIDER), g.id(ANGEL)].sort());
    expectLegal(g, action);
  });

  test('a card made unnecessary by a later one goes back', async () => {
    const g = game(BEARS, ELVES, ANGEL, ANGEL);
    g.act(0).cast(STUDY, { pay: true });
    const action = await answer(g);
    if (action.kind !== 'chooseCards') throw new Error('expected chooseCards');
    expect(action.objects.length).toBe(2);
    expectLegal(g, action);
  });
});
