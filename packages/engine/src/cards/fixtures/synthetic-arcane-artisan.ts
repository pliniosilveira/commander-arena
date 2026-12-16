/**
 * SYNTHETIC CARD FOR A CREATURE THAT HAS A PLAYER EXILE A CARD FROM THEIR HAND AND MAKES A TOKEN COPY OF IT. NOT A REAL MAGIC CARD.
 *
 * Invented for the tests of Arcane Artisan: "{2}{U}, {T}: Target player draws a card, then exiles a card from their hand. If a creature card is exiled this way, that player creates a
 * token that's a copy of that card. When this creature leaves the battlefield, exile all tokens created with it at the beginning of the next end step." (`exileOwnHandCard` of the
 * target player, a `conditional` on `objectMatches` of `moved` in exile, a `createToken` of a `copyOf` `moved` made by the target with `linked`, and a `delayedTrigger` exiling
 * `createdWithThis`; CR 701.13, 402.1, 608.2c, 707.2, 607.2a, 603.7). Name starts with "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle text, and
 * it is not the definition of a real card (the real one is read from the golden corpus by the grammar and has the same abilities).
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

const TARGET = { kind: 'target', id: 't1' } as const;

export const SYNTHETIC_ARCANE_ARTISAN_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Hand Copier',
    manaCost: ['2', 'U'],
    types: ['creature'],
    subtypes: ['Human', 'Wizard'],
    colors: ['U'],
    colorIdentity: ['U'],
    power: 0,
    toughness: 3,
    oracleText:
      "{2}{U}, {T}: Target player draws a card, then exiles a card from their hand. If a creature card is exiled this way, that player creates a token that's a copy of that card. When this creature leaves the battlefield, exile all tokens created with it at the beginning of the next end step.",
    abilities: [
      {
        kind: 'activated',
        cost: [{ kind: 'mana', symbols: ['2', 'U'] }, { kind: 'tap' }],
        targets: [{ id: 't1', what: { kind: 'player', filter: 'any' } }],
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'draw', player: TARGET, count: 1 },
            { kind: 'exileOwnHandCard', players: TARGET },
            {
              kind: 'conditional',
              condition: {
                kind: 'objectMatches',
                of: { kind: 'moved' },
                filter: { types: ['creature'] },
                inZone: 'exile',
              },
              effect: {
                kind: 'createToken',
                token: { kind: 'copyOf', object: { kind: 'moved' } },
                count: 1,
                controller: TARGET,
                linked: true,
              },
            },
          ],
        },
      },
      {
        kind: 'triggered',
        trigger: { kind: 'leavesBattlefield', what: { kind: 'this' } },
        effect: {
          kind: 'delayedTrigger',
          at: { step: 'endStep', whose: 'each' },
          effect: { kind: 'exile', objects: { kind: 'createdWithThis' } },
        },
      },
    ],
  }),
];
