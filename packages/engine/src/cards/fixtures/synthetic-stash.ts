/**
 * SYNTHETIC CARD FOR THE PERMISSION TO PLAY THE CARDS WITH COUNTERS A PLAYER DOES NOT OWN. NOT A REAL MAGIC CARD.
 *
 * Invented for the tests of `playFromExiledByYou` with `notOwned`, `anyManaType` and the `yourTurn` condition ("During your turn, you may play cards you don't own with stash counters on them
 * from exile, and mana of any type can be spent to cast those spells."), with the trigger that puts the counters there. Its name starts with "SYNTHETIC "; oracleId is null. The text
 * describes what the AST does; it is not Oracle text, and it is not the definition of a real card (the cards package checks that the grammar lowers the real Oracle text of the card these
 * pieces are for to the same nodes).
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_STASH_LIST: readonly CardDefinition[] = [
  singleFace({
    name: 'SYNTHETIC Stash Burglar',
    manaCost: ['1', 'B'],
    types: ['creature'],
    supertypes: ['legendary'],
    subtypes: ['Skeleton', 'Rogue'],
    colors: ['B'],
    colorIdentity: ['B'],
    power: 1,
    toughness: 1,
    oracleText:
      "Whenever an opponent discards a card, exile it from their graveyard with a stash counter on it.\nDuring your turn, you may play cards you don't own with stash counters on them from exile, and mana of any type can be spent to cast those spells.\n{3}{B}, {T}: Each opponent discards a card. Activate only as a sorcery.",
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'discarded', who: 'opponent' },
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'exile', objects: { kind: 'triggerSubject' }, fromZone: 'graveyard' },
            { kind: 'addCounters', objects: { kind: 'moved' }, counter: 'stash', count: 1 },
          ],
        },
      },
      {
        kind: 'static',
        static: {
          kind: 'playFromExiledByYou',
          counter: 'stash',
          notOwned: true,
          anySpell: true,
          anyManaType: true,
        },
        condition: { kind: 'yourTurn' },
      },
      {
        kind: 'activated',
        cost: [{ kind: 'mana', symbols: ['3', 'B'] }, { kind: 'tap' }],
        effect: { kind: 'discard', player: { kind: 'eachOpponent' }, count: 1 },
        timing: 'sorcery',
      },
    ],
  }),
];
