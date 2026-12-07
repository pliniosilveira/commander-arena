/**
 * SYNTHETIC CARDS FOR MANA THAT CAN BE SPENT ON A CREATURE SPELL OF THE CHOSEN TYPE OR A LEGENDARY CREATURE SPELL. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of `ManaAbility.spendOnly.orLegendary` (CR 106.6, 607.2d): "As this artifact enters, choose a creature type. {T}: Add {G}. Spend this mana only to cast
 * a creature spell of the chosen type or a legendary creature spell." and four one-mana spells to try it on. Names start with "SYNTHETIC "; oracleId is null. The text describes
 * what the AST does; it is not Oracle text, and none of these is the definition of a real card.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

const creature = (name: string, subtype: string, legendary: boolean): CardDefinition =>
  singleFace({
    name,
    manaCost: ['G'],
    ...(legendary ? { supertypes: ['legendary' as const] } : {}),
    types: ['creature'],
    subtypes: [subtype],
    colors: ['G'],
    colorIdentity: ['G'],
    power: 1,
    toughness: 1,
    oracleText: '',
    abilities: [],
  });

export const SYNTHETIC_MANA_LEGENDARY_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Crest Stone',
    manaCost: ['1'],
    types: ['artifact'],
    colors: [],
    colorIdentity: ['G'],
    oracleText:
      'As this artifact enters, choose a creature type. {T}: Add {G}. Spend this mana only to cast a creature spell of the chosen type or a legendary creature spell.',
    abilities: [
      { kind: 'replacement', replacement: { kind: 'asEntersChoose', what: 'creatureType' } },
      {
        kind: 'mana',
        cost: [{ kind: 'tap' }],
        production: { kind: 'fixed', mana: ['G'] },
        spendOnly: { types: ['creature'], chosenType: true, orLegendary: true },
      },
    ],
  }),
  creature('SYNTHETIC Crest Elf', 'Elf', false),
  creature('SYNTHETIC Crest Bear', 'Bear', false),
  creature('SYNTHETIC Crest Legend', 'Bear', true),
  // A legendary spell that is not a creature spell.
  singleFace({
    name: 'SYNTHETIC Crest Relic',
    manaCost: ['G'],
    supertypes: ['legendary'],
    types: ['artifact'],
    colors: ['G'],
    colorIdentity: ['G'],
    oracleText: '',
    abilities: [],
  }),
];
