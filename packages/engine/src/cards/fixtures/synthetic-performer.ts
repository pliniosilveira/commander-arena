/**
 * SYNTHETIC CARDS FOR COPYING A SPELL OR ABILITY FOR EACH OTHER PERMANENT AND PLAYER (CR 707.10, 707.10e, 115.3). NOT REAL MAGIC CARDS.
 *
 * Written out by hand for the engine tests (the cards package checks that the grammar lowers the Oracle text this stands for to these same nodes). Names start with "SYNTHETIC ";
 * oracleId is null. The text describes what the AST does; it is not Oracle text.
 */
import type { CardDefinition } from '../definition';
import { kw, singleFace } from './helpers';

export const SYNTHETIC_PERFORMER_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Echo Performer',
    manaCost: ['3', 'U', 'R'],
    types: ['creature'],
    subtypes: ['Human', 'Wizard'],
    colors: ['U', 'R'],
    colorIdentity: ['U', 'R'],
    power: 3,
    toughness: 3,
    oracleText:
      'Flash\nWhen this creature enters, if you cast it from your hand, choose target spell or ability that targets only a single permanent or player. Copy that spell or ability for each other permanent or player the spell or ability could target. Each copy targets a different one of those permanents and players.',
    abilities: [
      kw('flash'),
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
        interveningIf: { kind: 'wasCast', from: 'hand' },
        targets: [
          {
            id: 't1',
            what: {
              kind: 'object',
              filter: { zone: 'stack', targetsOnlyPermanentOrPlayer: true },
            },
          },
        ],
        effect: {
          kind: 'copySpell',
          spell: { kind: 'target', id: 't1' },
          newTargets: 'no',
          forEachOtherTarget: true,
        },
      },
    ],
  }),
];
