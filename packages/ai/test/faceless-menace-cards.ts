// SYNTHETIC cards of the Faceless Menace S-class cards for the agent tests: an instant that exchanges control of a noncreature spell and a creature (Sudden Substitution, CR 701.12a-b), a
// sorcery that deals damage to a creature, and a 0/0 creature that copies another creature as it enters or is turned face up until it is turned face down, with Morph {1}{U} (Vesuvan
// Shapeshifter, CR 708.11). Not real Scryfall data.
import type { CardDefinition } from '@commander-arena/engine';

const SPELL = { kind: 'target', id: 's' } as const;
const CREATURE = { kind: 'target', id: 'c' } as const;
export const SUB = 'SYNTHETIC Substitution'; // {2}{U}{U} instant: exchange control of target noncreature spell and target creature; the spell's controller may choose new targets
export const MAIM = 'SYNTHETIC Maim'; // {1}{R} sorcery: 3 damage to target creature
export const SHAPER = 'SYNTHETIC Shapeshifter'; // {3}{U}{U} 0/0, copies another creature as it enters or is turned face up, Morph {1}{U}

const face = (name: string, over: Partial<CardDefinition['faces'][number]>) => ({
  name,
  manaCost: [] as string[],
  supertypes: [],
  types: [],
  subtypes: [],
  colors: [],
  power: null,
  toughness: null,
  loyalty: null,
  defense: null,
  oracleText: 'SYNTHETIC',
  abilities: [],
  spell: null,
  ...over,
});

export const substitution: CardDefinition = {
  oracleId: null,
  name: SUB,
  layout: 'normal',
  faces: [
    face(SUB, {
      manaCost: ['2', 'U', 'U'],
      types: ['instant'],
      colors: ['U'],
      oracleText:
        "Exchange control of target noncreature spell and target creature. Then the spell's controller may choose new targets for it.",
      spell: {
        targets: [
          {
            id: 's',
            what: { kind: 'object', filter: { stackKind: 'spell', notTypes: ['creature'] } },
          },
          {
            id: 'c',
            what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
          },
        ],
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'exchangeControl', first: SPELL, second: CREATURE },
            { kind: 'chooseNewTargets', spell: SPELL, chooser: 'spellController' },
          ],
        },
      },
    }),
  ],
  colorIdentity: ['U'],
  support: 'supported',
};

export const maim: CardDefinition = {
  oracleId: null,
  name: MAIM,
  layout: 'normal',
  faces: [
    face(MAIM, {
      manaCost: ['1', 'R'],
      types: ['sorcery'],
      colors: ['R'],
      oracleText: 'SYNTHETIC Maim deals 3 damage to target creature.',
      spell: {
        targets: [
          {
            id: 'd',
            what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
          },
        ],
        effect: {
          kind: 'dealDamage',
          to: { kind: 'target', id: 'd' },
          amount: 3,
        },
      },
    }),
  ],
  colorIdentity: ['R'],
  support: 'supported',
};

const UPKEEP_DOWN = {
  kind: 'triggered',
  trigger: { kind: 'step', step: 'upkeep', whose: 'you' },
  optional: true,
  effect: { kind: 'turnFaceDown', objects: { kind: 'this' } },
} as const;

export const shaper: CardDefinition = {
  oracleId: null,
  name: SHAPER,
  layout: 'normal',
  faces: [
    face(SHAPER, {
      manaCost: ['3', 'U', 'U'],
      types: ['creature'],
      subtypes: ['Shapeshifter'],
      colors: ['U'],
      power: 0,
      toughness: 0,
      oracleText:
        'As this creature enters or is turned face up, you may choose another creature on the battlefield. If you do, until this creature is turned face down, it becomes a copy of that creature, except it has "At the beginning of your upkeep, you may turn this creature face down."\nMorph {1}{U}',
      abilities: [
        {
          kind: 'replacement',
          replacement: {
            kind: 'entersAsCopy',
            what: { types: ['creature'], other: true },
            optional: true,
            duration: 'permanent',
            orTurnedFaceUp: true,
            untilTurnedFaceDown: true,
            addTriggered: [UPKEEP_DOWN],
          },
        },
      ],
      alternativeCosts: [{ kind: 'morph', cost: [{ kind: 'mana', symbols: ['1', 'U'] }] }],
    }),
  ],
  colorIdentity: ['U'],
  support: 'supported',
};
