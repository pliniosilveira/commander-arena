/**
 * SYNTHETIC CARDS FOR THE FAE DOMINION DECK (issue 138). NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of what the real cards of the deck need from the engine, written out by hand (the cards package checks that the grammar lowers the real Oracle text to these
 * same nodes): an instant that counters a target spell unless its controller pays {2} plus an additional {1} for each Faerie the caster controls. Names start with "SYNTHETIC ";
 * oracleId is null. The text describes what the AST does; it is not Oracle text, and none of these is the definition of a real card.
 */
import type { Ability, Effect, SpellMode, TargetSpec } from '../../ast/types';
import type { CardDefinition } from '../definition';
import { kw, singleFace } from './helpers';

/** "Counter target spell unless its controller pays {2} plus an additional {1} for each Faerie you control." */
export const STUTTER_TARGETS: readonly TargetSpec[] = [
  { id: 't1', what: { kind: 'object', filter: { zone: 'stack', stackKind: 'spell' } } },
];
export const STUTTER_EFFECT: Effect = {
  kind: 'counterUnlessPays',
  objects: { kind: 'target', id: 't1' },
  cost: [{ kind: 'mana', symbols: ['2'] }],
  genericAmount: { kind: 'countOf', filter: { subtypes: ['Faerie'], controller: 'you' } },
};

/** "When this creature enters, sacrifice it unless you return another creature you control to its owner's hand." (CR 118.12a, 608.2d: the return is offered, and "another" leaves the source out) */
export const QUICKLING_TRIGGER: Ability = {
  kind: 'triggered',
  trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
  effect: {
    kind: 'sequence',
    effects: [
      {
        kind: 'may',
        effect: {
          kind: 'moveToZone',
          objects: {
            kind: 'choose',
            filter: { types: ['creature'], other: true, controller: 'you' },
          },
          to: 'hand',
        },
      },
      {
        kind: 'conditional',
        condition: { kind: 'not', term: { kind: 'didPrevious' } },
        effect: { kind: 'sacrifice', objects: { kind: 'this' } },
      },
    ],
  },
};

/** "Exile each creature with power greater than the number of cards in your hand." / "... less than ..." (CR 208.1, 402.1, 608.2c) */
export const HAND_SWEEP_MODES: readonly SpellMode[] = (['greater', 'less'] as const).map(
  (than): SpellMode => ({
    text: `Exile each creature with power ${than} than the number of cards in your hand.`,
    effect: {
      kind: 'exile',
      objects: {
        kind: 'each',
        filter: { zone: 'battlefield', types: ['creature'], powerComparedToHandSize: than },
      },
    },
  }),
);

export const SYNTHETIC_FAE_DOMINION_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Faerie Stutter',
    manaCost: ['U'],
    types: ['instant'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText:
      'Counter target spell unless its controller pays {2} plus an additional {1} for each Faerie you control.',
    spell: { targets: STUTTER_TARGETS, effect: STUTTER_EFFECT },
  }),
  singleFace({
    name: 'SYNTHETIC Faerie Pixie',
    manaCost: ['U'],
    types: ['creature'],
    subtypes: ['Faerie'],
    colors: ['U'],
    colorIdentity: ['U'],
    power: 1,
    toughness: 1,
    oracleText: 'Flying',
    abilities: [kw('flying')],
  }),
  singleFace({
    name: 'SYNTHETIC Faerie Springer',
    manaCost: ['3', 'U'],
    types: ['creature'],
    subtypes: ['Faerie'],
    colors: ['U'],
    colorIdentity: ['U'],
    power: 2,
    toughness: 2,
    oracleText:
      "Flash\nFlying\nWhen this creature enters, sacrifice it unless you return another creature you control to its owner's hand.",
    abilities: [kw('flash'), kw('flying'), QUICKLING_TRIGGER],
  }),
  singleFace({
    name: 'SYNTHETIC Hand Sweep',
    manaCost: ['3', 'B', 'B'],
    types: ['sorcery'],
    colors: ['B'],
    colorIdentity: ['B'],
    oracleText: `Choose one —\n• ${HAND_SWEEP_MODES[0]?.text}\n• ${HAND_SWEEP_MODES[1]?.text}`,
    spell: { chooseModes: { min: 1, max: 1 }, modes: [...HAND_SWEEP_MODES] },
  }),
  // "Choose two target creatures controlled by different players. Return those creatures to their owners' hands."
  singleFace({
    name: 'SYNTHETIC Run Apart',
    manaCost: ['1', 'U'],
    types: ['instant'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText:
      "Choose two target creatures controlled by different players. Return those creatures to their owners' hands.",
    spell: {
      targets: [
        {
          id: 't1',
          what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
          min: 2,
          max: 2,
          differentControllers: true,
        },
      ],
      effect: { kind: 'moveToZone', objects: { kind: 'target', id: 't1' }, to: 'hand' },
    },
  }),
  // "Whenever a creature you control with flying attacks, you may have it become a red Dragon with base power and toughness 4/4 in addition to its other colors and types until end of turn."
  singleFace({
    name: 'SYNTHETIC Dragon Caller',
    manaCost: ['4', 'U'],
    types: ['enchantment'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText:
      'Whenever a creature you control with flying attacks, you may have it become a red Dragon with base power and toughness 4/4 in addition to its other colors and types until end of turn.',
    abilities: [
      {
        kind: 'triggered',
        trigger: {
          kind: 'attacks',
          what: { types: ['creature'], keywords: ['flying'], controller: 'you' },
        },
        effect: {
          kind: 'sequence',
          effects: [
            {
              kind: 'setTypes',
              objects: { kind: 'triggerSubject' },
              subtypes: ['Dragon'],
              additive: true,
              duration: 'untilEndOfTurn',
            },
            {
              kind: 'setColors',
              objects: { kind: 'triggerSubject' },
              colors: ['R'],
              duration: 'untilEndOfTurn',
              additive: true,
            },
            {
              kind: 'setPt',
              objects: { kind: 'triggerSubject' },
              power: 4,
              toughness: 4,
              duration: 'untilEndOfTurn',
            },
          ],
        },
        optional: true,
      },
    ],
  }),
  // "Whenever you cast a Faerie or Wizard permanent spell, copy it."
  singleFace({
    name: 'SYNTHETIC Echo Hall',
    manaCost: ['3', 'U'],
    types: ['enchantment'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText: 'Whenever you cast a Faerie or Wizard permanent spell, copy it.',
    abilities: [
      {
        kind: 'triggered',
        trigger: {
          kind: 'castSpell',
          filter: {
            notTypes: ['instant', 'sorcery'],
            stackKind: 'spell',
            anyOf: [{ subtypes: ['Faerie'] }, { subtypes: ['Wizard'] }],
          },
          by: 'you',
        },
        effect: { kind: 'copySpell', spell: { kind: 'triggerSubject' }, newTargets: 'no' },
      },
    ],
  }),
  // "Put onto the battlefield under your control all creature cards in all graveyards that were put there from the battlefield this turn."
  singleFace({
    name: 'SYNTHETIC Grave Encore',
    manaCost: ['4', 'B'],
    types: ['instant'],
    colors: ['B'],
    colorIdentity: ['B'],
    oracleText:
      'Put onto the battlefield under your control all creature cards in all graveyards that were put there from the battlefield this turn.',
    spell: {
      effect: {
        kind: 'moveToZone',
        objects: {
          kind: 'each',
          filter: { zone: 'graveyard', types: ['creature'], putFromBattlefieldThisTurn: true },
        },
        to: 'battlefield',
        controller: 'you',
      },
    },
  }),
  // "Whenever one or more Faeries you control deal combat damage to a player, that player creates a 4/2 red Pirate creature token with "This token can't block." The token is goaded for the rest of the game."
  singleFace({
    name: 'SYNTHETIC Pirate Faerie',
    manaCost: ['2', 'B'],
    types: ['creature'],
    subtypes: ['Faerie', 'Rogue'],
    colors: ['B'],
    colorIdentity: ['B'],
    power: 3,
    toughness: 1,
    oracleText:
      'Flying\nWhenever one or more Faeries you control deal combat damage to a player, that player creates a 4/2 red Pirate creature token with "This token can\'t block." The token is goaded for the rest of the game.',
    abilities: [
      kw('flying'),
      {
        kind: 'triggered',
        trigger: {
          kind: 'combatDamageBatch',
          what: { subtypes: ['Faerie'], controller: 'you' },
          to: 'player',
        },
        effect: {
          kind: 'sequence',
          effects: [
            {
              kind: 'createToken',
              token: {
                kind: 'custom',
                definition: {
                  name: 'Pirate',
                  manaCost: null,
                  supertypes: [],
                  types: ['creature'],
                  subtypes: ['Pirate'],
                  colors: ['R'],
                  power: 4,
                  toughness: 2,
                  loyalty: null,
                  defense: null,
                  oracleText: "This creature can't block.",
                  abilities: [
                    {
                      kind: 'static',
                      static: {
                        kind: 'restriction',
                        subject: { kind: 'this' },
                        restriction: 'cantBlock',
                      },
                    },
                  ],
                },
              },
              count: 1,
              controller: { kind: 'triggerPlayer' },
            },
            { kind: 'goad', objects: { kind: 'moved' }, forever: true },
          ],
        },
      },
    ],
  }),
  // "When this creature enters, you may pay {X}. When you do, you may cast target instant or sorcery card with mana value X from a graveyard without paying its mana cost. If that spell would be put into a graveyard, exile it instead."
  singleFace({
    name: 'SYNTHETIC Echo Forager',
    manaCost: ['1', 'U', 'B'],
    types: ['creature'],
    subtypes: ['Faerie', 'Rogue'],
    colors: ['U', 'B'],
    colorIdentity: ['U', 'B'],
    power: 2,
    toughness: 1,
    oracleText:
      'Flying\nWhen this creature enters, you may pay {X}. When you do, you may cast target instant or sorcery card with mana value X from a graveyard without paying its mana cost. If that spell would be put into a graveyard, exile it instead.',
    abilities: [
      kw('flying'),
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
        effect: {
          kind: 'payAnyAmount',
          symbol: '1',
          reflexive: {
            targets: [
              {
                id: 't1',
                what: {
                  kind: 'object',
                  filter: {
                    zone: 'graveyard',
                    manaValueTriggerAmount: true,
                    anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }],
                  },
                },
              },
            ],
            effect: {
              kind: 'castCard',
              object: { kind: 'target', id: 't1' },
              exileInstead: true,
              free: true,
            },
          },
        },
      },
    ],
  }),
  // "{X}{U/B}: Choose a color. Target opponent exiles the top X cards of their library. For each card of the chosen color exiled this way, create a 1/1 blue and black Faerie Rogue creature token with flying."
  singleFace({
    name: 'SYNTHETIC Color Queen',
    manaCost: ['3', 'U'],
    types: ['enchantment'],
    colors: ['U'],
    colorIdentity: ['U', 'B'],
    oracleText:
      '{X}{U/B}: Choose a color. Target opponent exiles the top X cards of their library. For each card of the chosen color exiled this way, create a 1/1 blue and black Faerie Rogue creature token with flying.',
    abilities: [
      {
        kind: 'activated',
        cost: [{ kind: 'mana', symbols: ['X', 'U/B'] }],
        targets: [{ id: 't1', what: { kind: 'player', filter: 'opponent' } }],
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'chooseColor' },
            {
              kind: 'exileTop',
              count: { kind: 'x' },
              from: { kind: 'target', id: 't1' },
            },
            {
              kind: 'createToken',
              token: {
                kind: 'custom',
                definition: {
                  name: 'Faerie Rogue',
                  manaCost: null,
                  supertypes: [],
                  types: ['creature'],
                  subtypes: ['Faerie', 'Rogue'],
                  colors: ['U', 'B'],
                  power: 1,
                  toughness: 1,
                  loyalty: null,
                  defense: null,
                  oracleText: '',
                  abilities: [kw('flying')],
                },
              },
              count: { kind: 'movedCount', filter: { chosenColor: true } },
            },
          ],
        },
      },
    ],
  }),
  // "You may cast this spell as though it had flash by tapping three untapped creatures you control with flying in addition to paying its other costs. / Destroy all creatures."
  singleFace({
    name: 'SYNTHETIC Faerie Scouring',
    manaCost: ['4', 'B', 'B'],
    types: ['sorcery'],
    colors: ['B'],
    colorIdentity: ['B'],
    oracleText:
      'You may cast this spell as though it had flash by tapping three untapped creatures you control with flying in addition to paying its other costs.\nDestroy all creatures.',
    abilities: [
      {
        kind: 'static',
        static: {
          kind: 'castAsThoughFlash',
          spells: { kind: 'this' },
          instantSpeedTap: {
            filter: { types: ['creature'], keywords: ['flying'], controller: 'you' },
            count: 3,
          },
        },
      },
    ],
    spell: {
      effect: {
        kind: 'destroy',
        objects: { kind: 'each', filter: { zone: 'battlefield', types: ['creature'] } },
      },
    },
  }),
];
