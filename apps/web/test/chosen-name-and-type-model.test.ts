/** The label of an Equipment that chose a card name and a creature type as it became attached (Psychic Paper, CR 607.2d): both are shown. No DOM. */
import { describe, expect, test } from 'vitest';
import { chosenLabel } from '../src/game/chosen';

describe('a chosen name and creature type', () => {
  test('both are shown', () => {
    expect(chosenLabel({ chosen: { cardName: 'Llanowar Elves', creatureType: 'Elf' } })).toEqual({
      short: 'Llanowar Elves, Elf',
      title: 'Chosen name and type: Llanowar Elves, Elf',
      heading: 'Chosen name and type',
    });
  });
});
