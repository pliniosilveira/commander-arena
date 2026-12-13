/**
 * SYNTHETIC CARDS FOR A CARD EXILED AS A PERMANENT ENTERS (Living Lore, CR 614.12, 607.2a, 406.3). NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of what happens to a permanent that exiled a card as it entered (`asEntersExile`) when the exiled card leaves exile: the instant "returns" a card from exile
 * to its owner's hand. Names start with "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle text, and none of these is the definition of a real card.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_LORE_EXILE_LIST: readonly CardDefinition[] = [
  // "Return target card in exile to its owner's hand."
  singleFace({
    name: 'SYNTHETIC Exile Retriever',
    manaCost: ['U'],
    types: ['instant'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText: "Return target card in exile to its owner's hand.",
    spell: {
      targets: [{ id: 't1', what: { kind: 'object', filter: { zone: 'exile' } } }],
      effect: { kind: 'moveToZone', objects: { kind: 'target', id: 't1' }, to: 'hand' },
    },
  }),
];
