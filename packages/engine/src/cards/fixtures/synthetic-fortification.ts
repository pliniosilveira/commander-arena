/**
 * SYNTHETIC CARD FOR A FORTIFICATION THAT TRIGGERS WHEN THE FORTIFIED LAND IS TAPPED FOR MANA. NOT A REAL MAGIC CARD.
 *
 * Invented for the tests of what the real card of that shape needs from the engine: the Fortify keyword (an Equip-like ability that attaches to a land you control, at sorcery
 * speed), and an ordinary triggered ability (it puts a counter on a target, so it is no mana ability) of the land being tapped for mana, whose effect reads the colors of the mana
 * that land produced. The name starts with "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle text.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_FORTIFICATION_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Fortified Camp',
    manaCost: ['3'],
    types: ['artifact'],
    subtypes: ['Fortification'],
    colors: [],
    colorIdentity: [],
    oracleText:
      'Whenever fortified land is tapped for mana, put a +1/+1 counter on target creature you control. If that creature shares a color with the mana that land produced, create a Junk token. Fortify {3}',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'tapsForMana', who: 'any', what: { hostOfSource: true } },
        targets: [
          {
            id: 't1',
            what: { kind: 'object', filter: { types: ['creature'], controller: 'you' } },
          },
        ],
        effect: {
          kind: 'sequence',
          effects: [
            {
              kind: 'addCounters',
              objects: { kind: 'target', id: 't1' },
              counter: '+1/+1',
              count: 1,
            },
            {
              kind: 'conditional',
              condition: {
                kind: 'objectMatches',
                of: { kind: 'target', id: 't1' },
                filter: { sharesColorWithTriggerMana: true },
              },
              effect: {
                kind: 'createToken',
                token: { kind: 'preset', preset: 'Junk' },
                count: 1,
              },
            },
          ],
        },
      },
      { kind: 'keyword', keyword: { kind: 'fortify', cost: [{ kind: 'mana', symbols: ['3'] }] } },
    ],
  }),
];
