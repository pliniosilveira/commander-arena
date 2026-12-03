/**
 * SYNTHETIC CARDS FOR "EXILE AN ARTIFACT CARD WITH MANA VALUE X FROM YOUR GRAVEYARD, CREATE TWO TOKENS THAT ARE COPIES OF THE EXILED CARD". NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of the shape of the third ability of Osgir, the Reconstructor (CR 107.3a, 602.2b, 202.3, 707.2): an `exileFromGraveyard` cost whose filter says
 * `manaValueX`, and a `createToken` of a `copyOf` the card the cost exiled (`moved`). Names start with "SYNTHETIC "; oracleId is null. The text describes what the AST does; it
 * is not Oracle text, and none of these is the definition of a real card.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

/** An artifact that gains its controller 1 life when it enters, with the mana cost given: the card whose copies the tests make. */
const gadget = (name: string, manaCost: readonly string[]): CardDefinition =>
  singleFace({
    name,
    manaCost,
    types: ['artifact'],
    colors: [],
    colorIdentity: [],
    oracleText: 'When this artifact enters, you gain 1 life.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
        effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
      },
    ],
  });

export const SYNTHETIC_GRAVEYARD_X_COPY_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Rebuilder',
    manaCost: ['4'],
    types: ['artifact', 'creature'],
    subtypes: ['Construct'],
    colors: [],
    colorIdentity: [],
    power: 4,
    toughness: 4,
    oracleText:
      '{X}, {T}, Exile an artifact card with mana value X from your graveyard: Create two tokens that are copies of the exiled card. Activate only as a sorcery.',
    abilities: [
      {
        kind: 'activated',
        cost: [
          { kind: 'mana', symbols: ['X'] },
          { kind: 'tap' },
          {
            kind: 'exileFromGraveyard',
            filter: { types: ['artifact'], manaValueX: true },
            count: 1,
          },
        ],
        timing: 'sorcery',
        effect: {
          kind: 'createToken',
          token: { kind: 'copyOf', object: { kind: 'moved' } },
          count: 2,
        },
      },
    ],
  }),
  gadget('SYNTHETIC Gadget Zero', ['0']),
  gadget('SYNTHETIC Gadget Two', ['2']),
  gadget('SYNTHETIC Gadget Three', ['3']),
  gadget('SYNTHETIC Gadget Three Too', ['3']),
  gadget('SYNTHETIC Gadget Four', ['4']),
  singleFace({
    name: 'SYNTHETIC Husk Three',
    manaCost: ['3'],
    types: ['creature'],
    colors: [],
    colorIdentity: [],
    power: 1,
    toughness: 1,
    oracleText: 'A non-artifact card with mana value 3.',
  }),
];
