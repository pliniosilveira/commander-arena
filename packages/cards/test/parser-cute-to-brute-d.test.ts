// The single-card templates of the From Cute to Brute deck, group D: what the grammar writes for the real Oracle wordings (names replaced by ~) of Hagra Mauling, Guardian Project,
// Treasure Map, Hadana's Climb, Azor's Gateway and Shaile // Embrose. The near misses must stay unread.
import { describe, expect, test } from 'vitest';
import { dropped, type FaceType, readAll } from './parser-p5-helpers';

const abilities = (text: string, type: FaceType = 'creature', subtypes: readonly string[] = []) =>
  readAll(text, type, subtypes).abilities;

describe('Hagra Mauling', () => {
  test('"~ costs {1} less to cast if an opponent controls no basic lands."', () => {
    expect(
      abilities('~ costs {1} less to cast if an opponent controls no basic lands.', 'instant'),
    ).toEqual([
      {
        kind: 'static',
        static: { kind: 'costReduction', spells: { kind: 'this' }, amount: 1 },
        condition: {
          kind: 'opponentControlsNone',
          filter: { types: ['land'], supertypes: ['basic'] },
        },
      },
    ]);
  });

  test('near misses are not read', () => {
    for (const text of [
      '~ costs {1} less to cast if an opponent controls no basic land.',
      '~ costs {1} less to cast if an opponent controls no basic lands you control.',
    ]) {
      expect(dropped(text, 'instant')).toBeDefined();
    }
  });
});

describe('Guardian Project', () => {
  const text =
    "Whenever a nontoken creature you control enters, if it doesn't have the same name as another creature you control or a creature card in your graveyard, draw a card.";

  test('the enters trigger with the intervening "if" on the names', () => {
    expect(abilities(text, 'enchantment')).toEqual([
      {
        kind: 'triggered',
        trigger: {
          kind: 'entersBattlefield',
          what: { types: ['creature'], token: false, controller: 'you' },
        },
        interveningIf: {
          kind: 'not',
          term: {
            kind: 'subjectSharesNameWith',
            among: [
              { zone: 'battlefield', types: ['creature'], controller: 'you' },
              { zone: 'graveyard', types: ['creature'], controller: 'you' },
            ],
          },
        },
        effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
      },
    ]);
  });

  test('the positive form and the battlefield alone', () => {
    expect(
      abilities(
        'Whenever a creature you control enters, if it has the same name as another creature you control, you gain 1 life.',
        'enchantment',
      ),
    ).toMatchObject([
      {
        interveningIf: {
          kind: 'subjectSharesNameWith',
          among: [{ zone: 'battlefield', types: ['creature'], controller: 'you' }],
        },
      },
    ]);
  });

  test('it is read only as the intervening "if" of a trigger', () => {
    expect(
      dropped(
        "Draw a card if it doesn't have the same name as another creature you control.",
        'enchantment',
      ),
    ).toBeDefined();
  });
});
