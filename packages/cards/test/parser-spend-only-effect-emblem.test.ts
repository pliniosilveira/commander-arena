// "+1: Add {R}{R}{R}. Spend this mana only to cast instant or sorcery spells." (a loyalty ability: the mana is an effect, CR 605.1a, 106.6) and the emblem "You may cast instant and
// sorcery spells from your graveyard. If a spell cast this way would be put into your graveyard, exile it instead." (CR 114, 601.2a, 614.1a), through the grammar. The wording of
// Jaya Ballard; the other lines are SYNTHETIC siblings and near misses. Rule numbers are those the code cites already (the CR text is not in this checkout: unverified here).
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

const abilities = (text: string) => readAll(text, 'planeswalker').abilities;

describe('mana an ability that uses the stack adds, with a spend restriction', () => {
  test('RRR for instant or sorcery spells: the restriction is on the production of the effect', () => {
    expect(
      abilities('+1: Add {R}{R}{R}. Spend this mana only to cast instant or sorcery spells.'),
    ).toMatchObject([
      {
        kind: 'activated',
        effect: {
          kind: 'addMana',
          mana: {
            kind: 'fixed',
            mana: ['R', 'R', 'R'],
            spendOnly: { types: ['instant', 'sorcery'] },
          },
        },
      },
    ]);
  });

  test('a creature restriction reads the same way', () => {
    expect(
      abilities('+1: Add {G}{G}. Spend this mana only to cast creature spells.'),
    ).toMatchObject([
      {
        effect: {
          kind: 'addMana',
          mana: { kind: 'fixed', mana: ['G', 'G'], spendOnly: { types: ['creature'] } },
        },
      },
    ]);
  });

  test.each([
    // A creature type says more than the card types the effect carries.
    '+1: Add {R}{R}. Spend this mana only to cast an Angel spell.',
    // An ability too: the engine's effect restriction names spells alone.
    '+1: Add {R}{R}. Spend this mana only to cast Dragon spells or activate abilities of Dragons.',
    // Two restrictions.
    '+1: Add {R}{R}. Spend this mana only to cast creature spells. Spend this mana only to cast artifact spells.',
  ])('is not read: %s', (text) => {
    expect(dropped(text, 'planeswalker')).toBeDefined();
  });
});

describe('the emblem that lets you cast instants and sorceries from your graveyard', () => {
  test('the emblem has the permission with the exile rider, with no limit', () => {
    expect(
      abilities(
        '−8: You get an emblem with "You may cast instant and sorcery spells from your graveyard. If a spell cast this way would be put into your graveyard, exile it instead."',
      ),
    ).toMatchObject([
      {
        kind: 'activated',
        effect: {
          kind: 'createEmblem',
          abilities: [
            {
              kind: 'static',
              static: {
                kind: 'playFromGraveyardOnceEachTurn',
                exileInstead: true,
                unlimited: true,
              },
            },
          ],
        },
      },
    ]);
  });

  test.each([
    // No rider: the permission alone is a different ability.
    '−8: You get an emblem with "You may cast instant and sorcery spells from your graveyard."',
    // Another list of types.
    '−8: You get an emblem with "You may cast creature and sorcery spells from your graveyard. If a spell cast this way would be put into your graveyard, exile it instead."',
    // Another player\'s graveyard.
    '−8: You get an emblem with "You may cast instant and sorcery spells from an opponent\'s graveyard. If a spell cast this way would be put into your graveyard, exile it instead."',
  ])('is not read: %s', (text) => {
    expect(dropped(text, 'planeswalker')).toBeDefined();
  });
});
