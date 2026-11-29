/**
 * SYNTHETIC CARD FOR THE LINKED-EXILE PERMISSION OF THE PLAYER WHOSE TURN IT IS. NOT A REAL MAGIC CARD.
 *
 * Invented for the tests of three general pieces: the trigger "whenever an opponent loses the game" (`losesGame`), the permission of each player, in their own turn, to play one land or cast one
 * spell from among the cards a permanent exiled with its linked ability, with mana of any color (`playFromLinkedExile` with `turnPlayer`), and the trigger "whenever a player plays a land or
 * casts a spell from among those cards" (`playsCard` with `who` and `fromLinkedExile`), whose `triggerPlayer` exiles the top card of their own library. Its name starts with "SYNTHETIC ";
 * oracleId is null. The text describes what the AST does; it is not Oracle text, and it is not the definition of a real card (the cards package checks that the grammar lowers the real Oracle
 * text of the card these pieces are for to the same nodes).
 */
import type { Effect } from '../../ast/types';
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

/** "Exile the top card of each player's library", linked to the permanent (CR 607.2a, 701.13, 101.4). */
const EXILE_EACH: Effect = {
  kind: 'exileTop',
  count: 1,
  from: { kind: 'eachPlayer' },
  linked: true,
};

export const SYNTHETIC_SHARE_SPOILS_LIST: readonly CardDefinition[] = [
  // "Destroy target enchantment." (a way for a test to take the permanent away)
  singleFace({
    name: 'SYNTHETIC Spoils Breaker',
    manaCost: ['R'],
    types: ['instant'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText: 'Destroy target enchantment.',
    spell: {
      targets: [
        {
          id: 't1',
          what: { kind: 'object', filter: { zone: 'battlefield', types: ['enchantment'] } },
        },
      ],
      effect: { kind: 'destroy', objects: { kind: 'target', id: 't1' } },
    },
  }),
  singleFace({
    name: 'SYNTHETIC Spoils Keeper',
    manaCost: ['1', 'R'],
    types: ['enchantment'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText:
      "When this enchantment enters, exile the top card of each player's library. Whenever an opponent loses the game, exile the top card of each player's library. During each player's turn, that player may play a land or cast a spell from among cards exiled with this enchantment, and they may spend mana as though it were mana of any color to cast that spell. Whenever a player does, exile the top card of their library.",
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
        effect: EXILE_EACH,
      },
      {
        kind: 'triggered',
        trigger: { kind: 'losesGame', who: 'opponent' },
        effect: EXILE_EACH,
      },
      {
        kind: 'static',
        static: { kind: 'playFromLinkedExile', turnPlayer: { anyManaColor: true } },
      },
      {
        kind: 'triggered',
        trigger: { kind: 'playsCard', who: 'any', fromLinkedExile: true },
        effect: { kind: 'exileTop', count: 1, from: { kind: 'triggerPlayer' }, linked: true },
      },
    ],
  }),
];
