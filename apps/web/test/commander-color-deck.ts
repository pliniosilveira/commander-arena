/** A deck whose SYNTHETIC commander has "choose a color before the game begins" (CR 903.4b), for the web tests. */
import {
  type CardDefinition,
  type DeckConfig,
  deckOf,
  syntheticCard,
} from '@commander-arena/engine';

export const PIPER = 'SYNTHETIC Color Piper';

function piper(): CardDefinition {
  const base = syntheticCard('SYNTHETIC Siege of Choices');
  const face = base.faces[0];
  if (face === undefined) throw new Error('no face');
  return {
    ...base,
    name: PIPER,
    colorIdentity: [],
    faces: [
      {
        ...face,
        name: PIPER,
        manaCost: ['3'],
        supertypes: ['legendary'],
        types: ['creature'],
        subtypes: ['Shapeshifter'],
        colors: [],
        power: 3,
        toughness: 3,
        oracleText:
          'If this creature is your commander, choose a color before the game begins. This creature is the chosen color.',
        abilities: [{ kind: 'static', static: { kind: 'chosenCommanderColor' } }],
      },
    ],
  };
}

/** The commander and 99 copies of one card: a land of one color leaves only that color to choose, Sol Ring leaves all five. */
export const piperDeck = (land: string): DeckConfig => ({
  cards: [piper(), ...deckOf([[land, 99]])],
  commanders: [0],
});
