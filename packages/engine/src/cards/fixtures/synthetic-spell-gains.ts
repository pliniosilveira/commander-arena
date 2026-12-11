/**
 * SYNTHETIC CARD FOR A SPELL THAT GAINS KEYWORDS. NOT A REAL MAGIC CARD.
 *
 * Invented for the tests of "Whenever you cast an instant or sorcery spell, that spell gains deathtouch and lifelink": the spell that was cast, on the stack, is given the keywords
 * for as long as it is the same object (CR 400.7: it ends as the spell resolves). Name starts with "SYNTHETIC "; oracleId is null.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_SPELL_GAINS_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Spell Booster',
    manaCost: ['B'],
    types: ['creature'],
    subtypes: ['Human'],
    colors: ['B'],
    colorIdentity: ['B'],
    power: 1,
    toughness: 1,
    oracleText:
      'Whenever you cast an instant or sorcery spell, that spell gains deathtouch and lifelink.',
    abilities: [
      {
        kind: 'triggered',
        trigger: {
          kind: 'castSpell',
          filter: { anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }], stackKind: 'spell' },
          by: 'you',
        },
        effect: {
          kind: 'sequence',
          effects: [
            {
              kind: 'grantKeyword',
              objects: { kind: 'triggerSubject' },
              keyword: { kind: 'deathtouch' },
              duration: 'permanent',
            },
            {
              kind: 'grantKeyword',
              objects: { kind: 'triggerSubject' },
              keyword: { kind: 'lifelink' },
              duration: 'permanent',
            },
          ],
        },
      },
    ],
  }),
];
