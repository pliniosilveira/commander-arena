/**
 * Effect rule of the Exit from Exile deck (Journey to the Lost City): "Put all permanent cards exiled with ~ onto the battlefield, then sacrifice it." (CR 607.2a, 110.2a, 701.21a).
 * The lowering is `lower/put-all-linked-exiled.ts`.
 */
import { pattern } from '../../combinators';
import type { IrAmount, IrTypeList } from '../../ir/types';
import { defineRule } from '../registry';
import { type Clauses, single } from './operands';

const ID = 'effect.put-all-permanent-cards-exiled-with-then-sacrifice';

/**
 * `effect.put-all-permanent-cards-exiled-with-then-sacrifice`: every permanent card the permanent exiled with its linked ability (CR 607.2a) goes onto the battlefield under the control of
 * the player, then the permanent is sacrificed. The two instructions are one: "it" is the permanent itself. Not read: another place, "all cards" (the instants and sorceries would have no
 * place to go), "target", another verb after "then", a second instruction.
 */
export const EFFECT_PUT_ALL_PERMANENT_CARDS_EXILED_WITH_THEN_SACRIFICE = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['put'],
  cites: [
    'CR 607.2a (Linked Abilities)',
    'CR 110.2a (Permanents)',
    'CR 701.21a (Sacrifice)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: ['put all permanent cards exiled with ~ onto the battlefield, then sacrifice it'],
  rejects: [
    'put all permanent cards exiled with ~ onto the battlefield',
    'put all cards exiled with ~ onto the battlefield, then sacrifice it',
    'put all permanent cards exiled with ~ into your hand, then sacrifice it',
    'put all permanent cards exiled with ~ onto the battlefield, then draw a card',
    'put all permanent cards exiled with ~ onto the battlefield, then sacrifice it and draw a card',
    'put target permanent card exiled with ~ onto the battlefield, then sacrifice it',
  ],
  parse: single(
    ID,
    pattern(
      /put all permanent cards exiled with ~ onto the battlefield, then sacrifice it(?![\p{L}\p{N}])(?! and\b| then\b|,)/iu,
    ),
    () => ({ verb: 'putAllLinkedExiledThenSacrifice', args: {} }),
  ),
});

/**
 * `effect.return-all-exiled-with-to-battlefield`: "return all cards exiled with it to the battlefield under their owners' control" (Admonition Angel; CR 607.2a, 110.2a, 603.10a:
 * the leaves trigger of the permanent returns every card its linked ability exiled, each under its owner's control; the permanent is read as it last existed). The engine's
 * `moveToZone` of `linkedExile` to the battlefield under the owners' control. Not read: another zone, "your" control, "target", "each", a second instruction.
 */
export const EFFECT_RETURN_ALL_EXILED_WITH_TO_BATTLEFIELD = defineRule<Clauses>({
  id: 'effect.return-all-exiled-with-to-battlefield',
  family: 'effect',
  leading: ['return'],
  cites: [
    'CR 607.2a (Linked Abilities)',
    'CR 110.2a (Permanents)',
    'CR 603.10a (Handling Triggered Abilities)',
  ],
  examples: [
    "return all cards exiled with it to the battlefield under their owners' control",
    "return all cards exiled with ~ to the battlefield under their owners' control",
  ],
  rejects: [
    "return all cards exiled with it to their owners' hands",
    'return all cards exiled with it to the battlefield under your control',
    'return all cards exiled with it to the battlefield',
    "return target card exiled with it to the battlefield under its owner's control",
    "return all cards exiled with it to the battlefield under their owners' control and draw a card",
  ],
  parse: single(
    'effect.return-all-exiled-with-to-battlefield',
    pattern(
      /return all cards exiled with (?:it|~) to the battlefield under their owners['’] control(?![\p{L}\p{N}])(?!\s+and\b|,)/iu,
    ),
    () => ({ verb: 'returnAllLinkedExiledToBattlefield', args: {} }),
  ),
});

/**
 * `effect.put-each-permanent-card-exiled-with-owner`: "put each permanent card exiled with it onto the battlefield under the control of that card's owner" (Trove Warden; CR 607.2a,
 * 110.2a, 603.10a: as the leaves trigger above, for the permanent cards only, an instant or a sorcery has no place to go). The engine's `moveToZone` of the permanent cards of
 * `linkedExile` to the battlefield under their owners' control. Not read: "each card", another zone, "your" control, a second instruction.
 */
export const EFFECT_PUT_EACH_PERMANENT_CARD_EXILED_WITH_OWNER = defineRule<Clauses>({
  id: 'effect.put-each-permanent-card-exiled-with-owner',
  family: 'effect',
  leading: ['put'],
  cites: [
    'CR 607.2a (Linked Abilities)',
    'CR 110.2a (Permanents)',
    'CR 603.10a (Handling Triggered Abilities)',
  ],
  examples: [
    "put each permanent card exiled with it onto the battlefield under the control of that card's owner",
    "put each permanent card exiled with ~ onto the battlefield under the control of that card's owner",
  ],
  rejects: [
    "put each card exiled with it onto the battlefield under the control of that card's owner",
    'put each permanent card exiled with it onto the battlefield under your control',
    'put each permanent card exiled with it onto the battlefield',
    "put each permanent card exiled with it into its owner's hand",
    "put each permanent card exiled with it onto the battlefield under the control of that card's owner and draw a card",
  ],
  parse: single(
    'effect.put-each-permanent-card-exiled-with-owner',
    pattern(
      /put each permanent card exiled with (?:it|~) onto the battlefield under the control of that card['’]s owner(?![\p{L}\p{N}])(?!\s+and\b|,)/iu,
    ),
    () => ({ verb: 'putEachLinkedExiledPermanentOwner', args: {} }),
  ),
});

/**
 * `effect.put-all-exiled-with-into-owners-hands`: "put all cards exiled with it into their owners' hands" (Expert-Level Safe; CR 607.2a, 400.3, 108.3: every card the permanent exiled with
 * its linked ability goes to its owner's hand, the permanent being read as it last existed when it has left already). The engine's `moveToZone` of `linkedExile` to the hand. Not read: another
 * zone, "your hand", "target", "each", only the permanent cards, a second instruction.
 */
export const EFFECT_PUT_ALL_EXILED_WITH_INTO_OWNERS_HANDS = defineRule<Clauses>({
  id: 'effect.put-all-exiled-with-into-owners-hands',
  family: 'effect',
  leading: ['put'],
  cites: ['CR 607.2a (Linked Abilities)', 'CR 400.3 (General)', 'CR 108.3 (Owner and Controller)'],
  examples: [
    "put all cards exiled with it into their owners' hands",
    "put all cards exiled with ~ into their owners' hands",
  ],
  rejects: [
    'put all cards exiled with it into your hand',
    "put all cards exiled with it onto the battlefield under their owners' control",
    "put all permanent cards exiled with it into their owners' hands",
    "put each card exiled with it into its owner's hand",
    "put all cards exiled with it into their owners' graveyards",
    "put all cards exiled with it into their owners' hands and draw a card",
    "put all cards exiled with it into their owners' hands, then sacrifice it",
    "put target card exiled with it into its owner's hand",
  ],
  parse: single(
    'effect.put-all-exiled-with-into-owners-hands',
    pattern(
      /put all cards exiled with (?:it|~) into their owners['’] hands(?![\p{L}\p{N}])(?!\s+and\b|,)/iu,
    ),
    () => ({ verb: 'putAllLinkedExiledIntoOwnersHands', args: {} }),
  ),
});

/**
 * `effect.return-exiled-cards-under-your-control`: "return the exiled cards to the battlefield under your control" (Day of the Dragons; CR 607.2a, 110.2a, 603.10a: the leaves trigger of
 * the permanent returns every card its linked ability exiled, the permanent being read as it last existed; each enters under the control of the player who performs the effect, not the
 * owner). The engine's `moveToZone` of `linkedExile` to the battlefield, `controller` `you`. Not read: "the exiled card", "their owners' control", another zone, "tapped", "target", a second
 * instruction.
 */
export const EFFECT_RETURN_EXILED_CARDS_UNDER_YOUR_CONTROL = defineRule<Clauses>({
  id: 'effect.return-exiled-cards-under-your-control',
  family: 'effect',
  leading: ['return'],
  cites: [
    'CR 607.2a (Linked Abilities)',
    'CR 110.2a (Permanents)',
    'CR 603.10a (Handling Triggered Abilities)',
  ],
  examples: ['return the exiled cards to the battlefield under your control'],
  rejects: [
    'return the exiled card to the battlefield under your control',
    "return the exiled cards to the battlefield under their owners' control",
    'return the exiled cards to the battlefield',
    'return the exiled cards to the battlefield tapped under your control',
    "return the exiled cards to their owners' hands",
    'return target exiled cards to the battlefield under your control',
    'return the exiled cards to the battlefield under your control and draw a card',
  ],
  parse: single(
    'effect.return-exiled-cards-under-your-control',
    pattern(
      /return the exiled cards to the battlefield under your control(?![\p{L}\p{N}])(?!\s+and\b|,)/iu,
    ),
    () => ({ verb: 'returnLinkedExiledUnderYourControl', args: {} }),
  ),
});

const EACH_TYPE_ID = 'effect.return-each-type-card-exiled-with-owner';

/**
 * `effect.return-each-type-card-exiled-with-owner`: "return each creature card exiled with ~ to the battlefield under its owner's control" (Endless Sands; CR 607.2a, 110.2a, 400.7: the
 * cards of one permanent type that the permanent exiled with its linked ability, read as the permanent last existed when it was sacrificed to pay for the ability; a token or a
 * permanent that was a creature only while it was exiled is no creature card, and the other cards stay exiled). The engine's `moveToZone` of the `linkedExile` cards a card-type filter
 * matches, under their owners' control. Not read: "all", "each card" (an instant has no place to go), "permanent", two types, "your" control, "tapped", "target", a second instruction.
 */
export const EFFECT_RETURN_EACH_TYPE_CARD_EXILED_WITH_OWNER = defineRule<Clauses>({
  id: EACH_TYPE_ID,
  family: 'effect',
  leading: ['return'],
  cites: [
    'CR 607.2a (Linked Abilities)',
    'CR 110.2a (Permanents)',
    'CR 400.7 (General)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    "return each creature card exiled with ~ to the battlefield under its owner's control",
    "return each artifact card exiled with it to the battlefield under its owner's control",
  ],
  rejects: [
    "return each card exiled with ~ to the battlefield under its owner's control",
    "return each instant card exiled with ~ to the battlefield under its owner's control",
    "return each permanent card exiled with ~ to the battlefield under its owner's control",
    "return all creature cards exiled with ~ to the battlefield under their owners' control",
    'return each creature card exiled with ~ to the battlefield under your control',
    'return each creature card exiled with ~ to the battlefield',
    "return each creature card exiled with ~ to the battlefield tapped under its owner's control",
    "return target creature card exiled with ~ to the battlefield under its owner's control",
    "return each creature card exiled with ~ to its owner's hand",
    "return each creature card exiled with ~ to the battlefield under its owner's control and draw a card",
    "return each creature card exiled with ~ to the battlefield under its owner's control, then sacrifice it",
  ],
  parse: single(
    EACH_TYPE_ID,
    pattern(
      /return each (artifact|creature|enchantment|land|planeswalker|battle) card exiled with (?:it|~) to the battlefield under its owner['’]s control(?![\p{L}\p{N}])(?!\s+and\b|,)/iu,
    ),
    (m): { verb: string; args: Record<string, IrTypeList> } => {
      const at = m.index ?? 0;
      return {
        verb: 'returnEachTypeLinkedExiledOwner',
        args: {
          types: {
            kind: 'typeList',
            subtypes: [],
            cardTypes: [(m[1] ?? '').toLowerCase()],
            span: { start: at, end: at + m[0].length },
            rule: EACH_TYPE_ID,
          },
        },
      };
    },
  ),
});

const COUNT_WORDS: Readonly<Record<string, number>> = { two: 2, three: 3, four: 4 };

/**
 * `effect.return-n-exiled-with-rest-bottom`: "return two cards exiled with ~ to the battlefield under their owners' control and put the rest on the bottom of their owners' libraries"
 * (Vault 13: Dweller's Journey; CR 607.2a, 110.2a, 401.4, 608.2d): the controller chooses that many of the cards the permanent exiled with its linked ability and returns them under their
 * owners' control; the other cards it exiled go to the bottom of their owners' libraries, each owner ordering theirs (CR 401.4). The engine's `moveToZone` of a `choose` of the cards
 * in exile, then of the `linkedExile` cards that are left. Not read: one card, another count, another place, "your" control, "target", a second instruction.
 */
export const EFFECT_RETURN_N_EXILED_WITH_REST_BOTTOM = defineRule<Clauses>({
  id: 'effect.return-n-exiled-with-rest-bottom',
  family: 'effect',
  leading: ['return'],
  cites: [
    'CR 607.2a (Linked Abilities)',
    'CR 110.2a (Permanents)',
    'CR 401.4 (Library)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    "return two cards exiled with ~ to the battlefield under their owners' control and put the rest on the bottom of their owners' libraries",
    "return three cards exiled with it to the battlefield under their owners' control and put the rest on the bottom of their owners' libraries",
  ],
  rejects: [
    "return one card exiled with ~ to the battlefield under their owners' control and put the rest on the bottom of their owners' libraries",
    "return two cards exiled with ~ to the battlefield under your control and put the rest on the bottom of their owners' libraries",
    "return two cards exiled with ~ to the battlefield under their owners' control and put the rest into their owners' graveyards",
    "return two cards exiled with ~ to the battlefield under their owners' control and put the rest on top of their owners' libraries",
    "return two cards exiled with ~ to the battlefield under their owners' control",
    "return two target cards exiled with ~ to the battlefield under their owners' control and put the rest on the bottom of their owners' libraries",
    "return two cards exiled with ~ to the battlefield under their owners' control and put the rest on the bottom of their owners' libraries and draw a card",
  ],
  parse: single(
    'effect.return-n-exiled-with-rest-bottom',
    pattern(
      /return (two|three|four) cards exiled with (?:it|~) to the battlefield under their owners['’] control and put the rest on the bottom of their owners['’] libraries(?![\p{L}\p{N}])(?!\s+and\b|,)/iu,
    ),
    (m): { verb: string; args: Record<string, IrAmount> } => {
      const at = m.index ?? 0;
      return {
        verb: 'returnLinkedExiledRestBottom',
        args: {
          count: {
            kind: 'number',
            value: COUNT_WORDS[(m[1] ?? '').toLowerCase()] ?? 2,
            span: { start: at, end: at + m[0].length },
          },
        },
      };
    },
  ),
});

export const PUT_ALL_LINKED_EXILED_EFFECT_RULES = [
  EFFECT_RETURN_EACH_TYPE_CARD_EXILED_WITH_OWNER,
  EFFECT_RETURN_EXILED_CARDS_UNDER_YOUR_CONTROL,
  EFFECT_RETURN_N_EXILED_WITH_REST_BOTTOM,
  EFFECT_PUT_ALL_PERMANENT_CARDS_EXILED_WITH_THEN_SACRIFICE,
  EFFECT_RETURN_ALL_EXILED_WITH_TO_BATTLEFIELD,
  EFFECT_PUT_EACH_PERMANENT_CARD_EXILED_WITH_OWNER,
  EFFECT_PUT_ALL_EXILED_WITH_INTO_OWNERS_HANDS,
];
