/**
 * SYNTHETIC cards for spells cast from elsewhere than the hand and free casts (the Kellan, the Kid deck, issue 1148). Names start with "SYNTHETIC "; oracleId is null. The text
 * describes what the AST does; it is not Oracle text, and none of these is the definition of a real card (the real one is read from the golden corpus by the grammar).
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_CAST_ELSEWHERE_LIST: readonly CardDefinition[] = [
  // "Draw a card for each spell you've cast this turn from anywhere other than your hand. Jump-start." ({1}{U} instant: jump-start casts it from the graveyard.)
  singleFace({
    name: 'SYNTHETIC Paradox Draw',
    manaCost: ['1', 'U'],
    types: ['instant'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText:
      "Draw a card for each spell you've cast this turn from anywhere other than your hand. Jump-start.",
    abilities: [{ kind: 'keyword', keyword: { kind: 'jumpStart' } }],
    spell: {
      effect: {
        kind: 'draw',
        player: { kind: 'you' },
        count: { kind: 'spellsCastThisTurn', notFromHand: true },
      },
    },
  }),
  // "Whenever a player casts an instant or sorcery spell from their hand, exile it instead of putting it into a graveyard as it resolves. {T}: Choose one of the cards exiled with ~ at
  // random. You may cast it without paying its mana cost." ({1} artifact; River Song's Diary without its upkeep timing and its count.)
  singleFace({
    name: 'SYNTHETIC Random Archive',
    manaCost: ['1'],
    types: ['artifact'],
    colors: [],
    colorIdentity: [],
    oracleText:
      'Whenever a player casts an instant or sorcery spell from their hand, exile it instead of putting it into a graveyard as it resolves. {T}: Choose one of the cards exiled with ~ at random. You may cast it without paying its mana cost.',
    abilities: [
      {
        kind: 'triggered',
        trigger: {
          kind: 'castSpell',
          filter: {
            stackKind: 'spell',
            castFromHand: true,
            anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }],
          },
          by: 'any',
        },
        effect: { kind: 'exileOnResolve', spell: { kind: 'triggerSubject' }, linked: true },
      },
      {
        kind: 'activated',
        cost: [{ kind: 'tap' }],
        effect: { kind: 'castFree', objects: { kind: 'linkedExile' }, atRandom: true },
      },
    ],
  }),
];
