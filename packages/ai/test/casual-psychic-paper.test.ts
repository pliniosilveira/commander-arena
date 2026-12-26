// CasualAgent answers the two questions of an Equipment that renames as it becomes attached (Psychic Paper; CR 201.4, 607.2d): a creature card name that takes none of its own legendary
// permanents to the legend rule, then the creature type its own creatures have most of. The Equipment is SYNTHETIC; the other cards are real fixtures.
import { applyAction, type CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { CasualAgent, RandomLegalAgent } from '../src/index';
import { CTX } from './helpers';

const face = {
  manaCost: ['2'],
  supertypes: [],
  subtypes: [],
  colors: [],
  power: null,
  toughness: null,
  loyalty: null,
  defense: null,
  spell: null,
} as const;

const PAPER: CardDefinition = {
  oracleId: null,
  name: 'SYNTHETIC AI Paper',
  layout: 'normal',
  faces: [
    {
      ...face,
      name: 'SYNTHETIC AI Paper',
      types: ['artifact'],
      subtypes: ['Equipment'],
      oracleText:
        'As this Equipment becomes attached to a creature, choose a creature card name and a creature type.',
      abilities: [
        { kind: 'replacement', replacement: { kind: 'asAttachedChoose', what: 'cardNameAndType' } },
        {
          kind: 'static',
          static: {
            kind: 'nameAndTypeAsChosen',
            subject: { kind: 'attached', types: ['creature'] },
          },
        },
        { kind: 'keyword', keyword: { kind: 'equip', cost: [{ kind: 'mana', symbols: ['2'] }] } },
      ],
    },
  ],
  colorIdentity: [],
  support: 'supported',
};

describe.each([
  ['CasualAgent', () => new CasualAgent({ seed: 1 })],
  ['RandomLegalAgent', () => new RandomLegalAgent({ seed: 1 })],
])('%s with the questions of a renaming Equipment', (_name, agent) => {
  test('answers both with answers the engine accepts', async () => {
    const g = scenario()
      .define(PAPER)
      .seat(0)
      .battlefield(PAPER.name, 'Plains', 'Plains', 'Grizzly Bears')
      .library('Plains', 'Plains')
      .seat(1)
      .library('Plains', 'Plains')
      .battlefield('Llanowar Elves')
      .build();
    g.act(0).activate(PAPER.name, { targets: ['Grizzly Bears'], pay: true });
    g.passAll();
    for (let question = 0; question < 2; question += 1) {
      const view = g.view(0);
      if (view.pending === null) throw new Error('the seat does not see its decision');
      const action = await agent().decide(view, view.pending, CTX);
      expect(action.kind).toBe('chooseOption');
      expect(applyAction(g.state, 0, action).ok).toBe(true);
      g.choose(0, action);
    }
    expect(g.object(PAPER.name).attachedTo).not.toBeNull();
    expect(g.object(PAPER.name).chosen?.creatureType).toBeDefined();
    g.expect.invariants();
  });
});
