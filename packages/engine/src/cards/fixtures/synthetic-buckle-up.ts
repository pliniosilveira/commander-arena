/**
 * SYNTHETIC CARDS FOR "THAT ARE ATTACKING" TOKENS, "ATTACKS ALONE" OF A COMMANDER AND "DEFENDING PLAYER CONTROLS MORE LANDS". NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of the Buckle Up deck group (CR 508.4, 506.5, 508.5, 603.4): the abilities are written as the parser lowers the Oracle lines of the three cards the
 * tests are shaped after, with invented names. Names start with "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle text, and none of
 * these is the definition of a real card.
 */
import type { Ability } from '../../ast/types';
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

const THIS = { kind: 'this' } as const;

const ANGEL = {
  kind: 'custom',
  definition: {
    name: 'Angel',
    manaCost: null,
    supertypes: [],
    types: ['creature'],
    subtypes: ['Angel'],
    colors: ['W'],
    power: 4,
    toughness: 4,
    loyalty: null,
    defense: null,
    oracleText: '',
    abilities: [
      { kind: 'keyword', keyword: { kind: 'flying' } },
      { kind: 'keyword', keyword: { kind: 'vigilance' } },
    ],
  },
} as const;

/** "Return target artifact card from your graveyard to the battlefield", the effect of an ability for each subject of "~ or a commander you control attacks alone". */
const RETURN: Pick<Extract<Ability, { kind: 'triggered' }>, 'targets' | 'effect'> = {
  targets: [
    {
      id: 't1',
      what: {
        kind: 'object',
        filter: { zone: 'graveyard', types: ['artifact'], controller: 'you' },
      },
    },
  ],
  effect: {
    kind: 'moveToZone',
    objects: { kind: 'target', id: 't1' },
    to: 'battlefield',
    controller: 'you',
  },
};

export const SYNTHETIC_BUCKLE_UP_LIST: readonly CardDefinition[] = [
  // "Whenever this creature attacks, create two 4/4 white Angel creature tokens with flying and vigilance that are attacking."
  singleFace({
    name: 'SYNTHETIC Attack Herald',
    manaCost: ['6', 'W', 'W'],
    types: ['creature'],
    subtypes: ['Angel'],
    colors: ['W'],
    colorIdentity: ['W'],
    power: 6,
    toughness: 6,
    oracleText:
      'Whenever this creature attacks, create two 4/4 white Angel creature tokens with flying and vigilance that are attacking.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'attacks', what: THIS },
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'createToken', token: ANGEL, count: 2 },
            { kind: 'enterAttacking', objects: { kind: 'moved' } },
          ],
        },
      },
    ],
  }),
  // "Whenever this creature or a commander you control attacks alone, return target artifact card from your graveyard to the battlefield."
  singleFace({
    name: 'SYNTHETIC Lone Enforcer',
    manaCost: ['3', 'W'],
    types: ['creature'],
    subtypes: ['Construct'],
    colors: ['W'],
    colorIdentity: ['W'],
    power: 2,
    toughness: 3,
    oracleText:
      'Whenever this creature or a commander you control attacks alone, return target artifact card from your graveyard to the battlefield.',
    abilities: [
      { kind: 'triggered', trigger: { kind: 'attacks', what: THIS, alone: true }, ...RETURN },
      {
        kind: 'triggered',
        trigger: {
          kind: 'attacks',
          what: { other: true, controller: 'you', commander: true },
          alone: true,
        },
        ...RETURN,
      },
    ],
  }),
  // "Whenever this creature attacks, if defending player controls more lands than you, search your library for a basic Plains card, put it onto the battlefield tapped,
  //  then shuffle."
  singleFace({
    name: 'SYNTHETIC Land Surveyor',
    manaCost: ['3', 'W'],
    types: ['creature'],
    subtypes: ['Human'],
    colors: ['W'],
    colorIdentity: ['W'],
    power: 2,
    toughness: 2,
    oracleText:
      'Whenever this creature attacks, if defending player controls more lands than you, search your library for a basic Plains card, put it onto the battlefield tapped, then shuffle.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'attacks', what: THIS },
        interveningIf: { kind: 'defendingPlayerHasMore', stat: 'lands' },
        effect: {
          kind: 'search',
          player: { kind: 'you' },
          filter: { supertypes: ['basic'], subtypes: ['Plains'] },
          max: 1,
          destinations: [{ zone: 'battlefield', tapped: true, count: 1 }],
          reveal: false,
          shuffle: true,
        },
      },
    ],
  }),
];
