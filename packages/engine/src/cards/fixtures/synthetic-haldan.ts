/**
 * SYNTHETIC CARDS FOR THE PERMISSION TO PLAY THE CARDS A PLAYER EXILED WITH COUNTERS ON THEM. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of two general pieces: the record of the player who exiled a card (`GameObject.exiledBy`, the controller of the effect that exiled it) and the static ability
 * `playFromExiledByYou` ("You may play lands and cast noncreature spells from among cards you exiled that have fetch counters on them, and you may spend mana as though it were mana of any
 * color to cast those spells."). Their names start with "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle text, and it is not the definition of a real
 * card (the cards package checks that the grammar lowers the real Oracle text of the card these pieces are for to the same nodes).
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_HALDAN_LIST: readonly CardDefinition[] = [
  // The permission itself, on a creature that a damage spell can kill (its permission is the permanent's).
  singleFace({
    name: 'SYNTHETIC Arcanist Scribe',
    manaCost: ['U'],
    types: ['creature'],
    subtypes: ['Wizard'],
    colors: ['U'],
    colorIdentity: ['U'],
    power: 1,
    toughness: 1,
    oracleText:
      'You may play lands and cast noncreature spells from among cards you exiled that have fetch counters on them, and you may spend mana as though it were mana of any color to cast those spells.',
    abilities: [
      {
        kind: 'static',
        static: { kind: 'playFromExiledByYou', counter: 'fetch', anyManaColor: true },
      },
    ],
  }),
  // The same permission for another kind of counter, to show that the kind is read.
  singleFace({
    name: 'SYNTHETIC Void Scribe',
    manaCost: ['U'],
    types: ['creature'],
    subtypes: ['Wizard'],
    colors: ['U'],
    colorIdentity: ['U'],
    power: 1,
    toughness: 1,
    oracleText:
      'You may play lands and cast noncreature spells from among cards you exiled that have void counters on them, and you may spend mana as though it were mana of any color to cast those spells.',
    abilities: [
      {
        kind: 'static',
        static: { kind: 'playFromExiledByYou', counter: 'void', anyManaColor: true },
      },
    ],
  }),
  // "Exile the top card of each player's library and put a fetch counter on each of them." (an instant, to be cast by any seat at any time)
  singleFace({
    name: 'SYNTHETIC Fetch Exiler',
    manaCost: ['R'],
    types: ['instant'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText:
      "Exile the top card of each player's library and put a fetch counter on each of them.",
    spell: {
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'exileTop', count: 1, from: { kind: 'eachPlayer' } },
          { kind: 'addCounters', objects: { kind: 'moved' }, counter: 'fetch', count: 1 },
        ],
      },
    },
  }),
  // The same without a counter, to show that the counter is what the permission asks for.
  singleFace({
    name: 'SYNTHETIC Plain Exiler',
    manaCost: ['R'],
    types: ['instant'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText: "Exile the top card of each player's library.",
    spell: { effect: { kind: 'exileTop', count: 1, from: { kind: 'eachPlayer' } } },
  }),
];
