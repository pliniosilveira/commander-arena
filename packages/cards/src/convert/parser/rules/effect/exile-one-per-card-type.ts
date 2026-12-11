/**
 * Effect rule of Grime Gorger: "exile up to one card of each card type from defending player's graveyard".
 *
 * - `effect.exile-one-of-each-type-from-graveyard`: the chooser picks cards of one graveyard, none or any number of them so that no card type is shared by two of the cards chosen
 *   (CR 205.2a, 608.2d, 508.5).
 */
import { fail, pattern } from '../../combinators';
import { defineRule, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const BOUNDARY = '(?![\\p{L}\\p{N}])';

/** Succeeds, reading nothing, when the text from here on is the end of the sentence (a period or the end of the text). */
const endsSentence = (ctx: { text: string }, pos: number): boolean =>
  /^(?:\.|$)/u.test(ctx.text.slice(pos));

/**
 * `effect.exile-one-of-each-type-from-graveyard`: "exile up to one card of each card type from defending player's graveyard" (Grime Gorger, CR 205.2a, 608.2d, 508.5, 406.1: the
 * controller chooses, without targeting, none or any number of the cards of the graveyard of the player the attacking creature attacks, no two sharing a card type, and exiles them).
 * The engine's `moveToZone` into exile of a `choose` with `onePerCardType` and `fromGraveyardOf` the defending player. Not read: another player, another number, another place or
 * destination, "target", "each", "at random", "may", a trailing instruction.
 */
export const EFFECT_EXILE_ONE_OF_EACH_TYPE_FROM_GRAVEYARD = defineRule<Clauses>({
  id: 'effect.exile-one-of-each-type-from-graveyard',
  family: 'effect',
  leading: ['exile'],
  cites: [
    'CR 205.2a (Card Types)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 508.5 (Declare Attackers Step)',
    'CR 406.1 (Exile)',
  ],
  examples: [
    "exile up to one card of each card type from defending player's graveyard",
    "Exile up to one card of each card type from defending player's graveyard",
    "exile up to one card of each card type from the defending player's graveyard",
  ],
  rejects: [
    "exile one card of each card type from defending player's graveyard",
    "exile up to two cards of each card type from defending player's graveyard",
    'exile up to one card of each card type from your graveyard',
    "exile up to one card of each card type from target player's graveyard",
    "exile up to one card of each color from defending player's graveyard",
    "exile up to one card of each card type from defending player's hand",
    "exile up to one card of each card type from defending player's graveyard and library",
    "exile up to one card of each card type from defending player's graveyard and draw a card",
    "exile up to one target card of each card type from defending player's graveyard",
    "exile up to one card of each card type at random from defending player's graveyard",
  ],
  parse: (ctx, pos) => {
    const id = 'effect.exile-one-of-each-type-from-graveyard';
    const r = spanned(
      pattern(
        new RegExp(
          `exile up to one card of each card type from (?:the )?defending player['’]s graveyard${BOUNDARY}`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    if (!endsSentence(ctx, r.pos)) return fail(ctx, pos);
    return {
      ok: true,
      value: [makeClause(id, 'exileOnePerCardType', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

/** Quiet: a line this rule does not read stops where it always did. */
export const EXILE_ONE_PER_CARD_TYPE_EFFECT_RULES = [
  quietly(EFFECT_EXILE_ONE_OF_EACH_TYPE_FROM_GRAVEYARD),
];
