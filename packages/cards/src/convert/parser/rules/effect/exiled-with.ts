/**
 * Effect rules of Valakut Exploration (the Tannuk landfall group): "exile the top card of your library. You may play that card for as long as it remains exiled." and "put them into their owner's graveyard" of its end step ability.
 */
import { pattern } from '../../combinators';
import type { IrAmount, IrDuration } from '../../ir/types';
import { defineRule, spanned } from '../registry';
import { BOUNDARY } from './dragons';
import { type Clauses, makeClause, single } from './operands';

/**
 * `effect.may-play-while-exiled`: "you may play that card for as long as it remains exiled", "you may play those cards for as long as they remain exiled" (CR 406.3, 601.2, 305.1, 611.2b):
 * the controller may cast the cards the instruction before it exiled, or play them as a land, for as long as they stay in exile (a card that leaves exile is a new object, CR 400.7).
 * The engine's `mayPlay` with `whileExiled` and no `lookAt`; the cards were exiled face up, which the lowering requires (a face-down card needs "look at and play",
 * `effect.may-look-and-play`). Not read: "look at", another length, "may cast", "may play" alone, a pronoun that does not agree with its verb, a trailing word.
 */
export const EFFECT_MAY_PLAY_WHILE_EXILED = defineRule<Clauses>({
  id: 'effect.may-play-while-exiled',
  family: 'effect',
  leading: ['you', 'play', 'for'],
  cites: [
    'CR 406.3 (Exile)',
    'CR 601.2 (Casting Spells)',
    'CR 305.1 (Lands)',
    'CR 611.2b (Continuous Effects)',
  ],
  examples: [
    'you may play that card for as long as it remains exiled',
    // Klaw, Master of Sound: the card the sentence before it exiled face down, as "it".
    'you may play it for as long as it remains exiled',
    'you may play those cards for as long as they remain exiled',
    // Black Cat, Cunning Thief (issue 685): the cards the instruction before it exiled.
    'you may play the exiled cards for as long as they remain exiled',
    // The "you may" of a triggered ability's sentence is read before the clauses.
    'play that card for as long as it remains exiled',
    // Hoarding Broodlord: the length first.
    'for as long as that card remains exiled, you may play it',
  ],
  rejects: [
    'for as long as those cards remain exiled, you may play it',
    'for as long as that card remains exiled, you may cast it',
    'you may play that card',
    'you may play that card this turn',
    'you may play that card for as long as it remains exiled.',
    'you may play those cards for as long as they remains exiled',
    'you may play that card for as long as they remain exiled',
    'you may play it for as long as they remain exiled',
    'you may cast it for as long as it remains exiled',
    'you may cast that card for as long as it remains exiled',
    'you may play target card for as long as it remains exiled',
    'you may look at and play that card for as long as it remains exiled',
    'you may play that card for as long as it remains exiled and draw a card',
    'you may play that card for as long as it remains exiled, then',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.may-play-while-exiled';
    const r = spanned(
      pattern(
        new RegExp(
          `(?:(?:you may )?play (?:(?:that card|it) for as long as it remains|(?:those|the exiled) cards for as long as they remain) exiled|for as long as that card remains exiled, you may play it)${BOUNDARY}(?!,| and\\b| then\\b)`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const duration: IrDuration = {
      kind: 'duration',
      scope: 'whileExiled',
      span: r.value.span,
      rule: id,
    };
    return {
      ok: true,
      value: [{ ...makeClause(id, 'mayPlay', {}, r.value.span), duration }],
      pos: r.pos,
    };
  },
});

/**
 * `effect.put-them-owners-graveyard`: "put them into their owner's graveyard" (CR 607.2a, 400.3, 701.13): the cards an intervening "if there are cards exiled with ~" counted go from exile to
 * their owners' graveyards. The engine's `moveToZone` of the `linkedExile` cards; the lowering reads "them" as those cards only after that condition, and refuses it anywhere else (the
 * pronoun would have no antecedent the engine could name). Not read: "it", a zone other than the graveyard, "their owners' graveyards", "your graveyard", a trailing word.
 */
export const EFFECT_PUT_THEM_OWNERS_GRAVEYARD = defineRule<Clauses>({
  id: 'effect.put-them-owners-graveyard',
  family: 'effect',
  leading: ['put'],
  cites: ['CR 607.2a (Linked Abilities)', 'CR 400.3 (General)'],
  examples: ["put them into their owner's graveyard", 'put them into their owner’s graveyard'],
  rejects: [
    "put it into its owner's graveyard",
    "put them into their owners' graveyards",
    'put them into your graveyard',
    "put them into their owner's hand",
    "put them into their owner's graveyard.",
    "put them into their owner's graveyard and draw a card",
    "put those cards into their owner's graveyard",
  ],
  parse: single(
    'effect.put-them-owners-graveyard',
    spanned(
      pattern(new RegExp(`put them into their owner['’]s graveyard${BOUNDARY}(?!['’])`, 'iu')),
    ),
    () => ({ verb: 'putExiledWithGraveyard', args: {} }),
  ),
});

/**
 * `effect.return-those-cards-owners-control`: "return those cards to the battlefield under their owner's control" (Colfenor's Urn; CR 607.2a, 400.3, 110.2a): the cards an intervening "if
 * three or more cards have been exiled with ~" counted go from exile to the battlefield, each under the control of its owner. The engine's `moveToZone` of the `linkedExile` cards with
 * `controller: 'owner'`; the lowering reads "those cards" as those cards only after that condition, and refuses it anywhere else (the words would have no antecedent the engine could
 * name). Not read: "them", "it", "tapped", another zone, "under your control", "their owners' control", a trailing word.
 */
export const EFFECT_RETURN_THOSE_CARDS_OWNERS_CONTROL = defineRule<Clauses>({
  id: 'effect.return-those-cards-owners-control',
  family: 'effect',
  leading: ['return'],
  cites: ['CR 607.2a (Linked Abilities)', 'CR 400.3 (General)', 'CR 110.2a (Permanents)'],
  examples: [
    "return those cards to the battlefield under their owner's control",
    'return those cards to the battlefield under their owner’s control',
  ],
  rejects: [
    "return those cards to the battlefield under their owner's control.",
    "return them to the battlefield under their owner's control",
    'return those cards to the battlefield under your control',
    'return those cards to the battlefield',
    "return those cards to the battlefield tapped under their owner's control",
    "return those cards to the battlefield under their owners' control",
    "return those cards to their owner's hand",
    "return those cards to the battlefield under their owner's control and draw a card",
    "return those cards to the battlefield under their owner's control at the beginning of the next end step",
    "return that card to the battlefield under their owner's control",
  ],
  parse: single(
    'effect.return-those-cards-owners-control',
    spanned(
      pattern(
        new RegExp(
          `return those cards to the battlefield under their owner['’]s control${BOUNDARY}(?!['’])(?!\\s+\\p{L})`,
          'iu',
        ),
      ),
    ),
    () => ({ verb: 'returnExiledWithBattlefield', args: {} }),
  ),
});

/**
 * `effect.return-up-to-x-exiled-with-to-hands`: "return up to X cards from among cards exiled with ~ to their owners' hands" (Bag of Devouring; CR 607.2a, 608.2d, 400.3, 107.3c): the controller
 * chooses none up to X of the cards the permanent exiled with its linked ability that are still in exile, and each goes to its owner's hand. X is what the sentence defines it as ("where X is
 * the result"); the lowering reads it. The engine's `moveToZone` of a `choose` among the linked exile. Not read: a number other than X, no "up to", the cards of another permanent, another zone,
 * "your hand", a trailing word.
 */
export const EFFECT_RETURN_UP_TO_X_EXILED_WITH_TO_HANDS = defineRule<Clauses>({
  id: 'effect.return-up-to-x-exiled-with-to-hands',
  family: 'effect',
  leading: ['return'],
  cites: [
    'CR 607.2a (Linked Abilities)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 400.3 (General)',
    'CR 107.3c (Numbers and Symbols)',
  ],
  examples: [
    "return up to X cards from among cards exiled with ~ to their owners' hands",
    'return up to X cards from among cards exiled with ~ to their owners’ hands',
  ],
  rejects: [
    "return X cards from among cards exiled with ~ to their owners' hands",
    "return up to two cards from among cards exiled with ~ to their owners' hands",
    "return up to X cards from among cards exiled with it to their owners' hands",
    "return up to X cards from among cards exiled with ~ to their owner's hand",
    'return up to X cards from among cards exiled with ~ to your hand',
    "return up to X cards from among cards exiled with ~ to the battlefield under their owners' control",
    "return up to X cards from among cards exiled with ~ to their owners' hands and draw a card",
    "return up to X cards exiled with ~ to their owners' hands",
  ],
  parse: single(
    'effect.return-up-to-x-exiled-with-to-hands',
    spanned(
      pattern(
        new RegExp(
          `return up to X cards from among cards exiled with ~ to their owners['’] hands${BOUNDARY}(?!['’])(?!\\s+and\\b)`,
          'iu',
        ),
      ),
    ),
    ({ span }) => ({
      verb: 'returnUpToExiledWith',
      args: {
        count: { kind: 'x', span } satisfies IrAmount,
      },
    }),
  ),
});

/**
 * `effect.exile-them-again`: "exile them again" (Lae'zel's Acrobatics; CR 400.7, 406.1): the objects the instruction before it put onto the battlefield (the same cards that were exiled and
 * came back are new objects, CR 400.7) go to exile again. The engine's `exile` of `moved`; the lowering reads "them" only after a return of "those cards" that followed the exile of a whole group,
 * and refuses it anywhere else (the words would have no antecedent the engine could name). Not read: "it", "those cards", a reason other than "again", a trailing word.
 */
export const EFFECT_EXILE_THEM_AGAIN = defineRule<Clauses>({
  id: 'effect.exile-them-again',
  family: 'effect',
  leading: ['exile'],
  cites: ['CR 400.7 (General)', 'CR 406.1 (Exile)'],
  examples: ['exile them again'],
  rejects: [
    'exile them',
    'exile it again',
    'exile those cards again',
    'exile them again.',
    'exile them again and draw a card',
    'exile them again until end of turn',
  ],
  parse: single(
    'effect.exile-them-again',
    spanned(pattern(new RegExp(`exile them again${BOUNDARY}(?!\\s+\\p{L})(?!['\u2019])`, 'iu'))),
    () => ({ verb: 'exileThemAgain', args: {} }),
  ),
});

/**
 * `effect.return-exiled-with-at-random`: "return a card exiled with ~ at random to its owner's hand" (Negative Zone Portal, CR 607.2a, 701.13, 400.3): one of the cards the permanent exiled
 * with its linked ability that is still in exile, picked by the game (nobody chooses), goes to its owner's hand. The engine's `moveToZone` with `atRandom` of the `linkedExile` cards; "it"
 * for the permanent is read as `~` does (the permanent may have been sacrificed by the sentence before it: last-known information). Not read: "target", "each", "two cards", another
 * zone, "from a graveyard", "at random" missing, a trailing word.
 */
export const EFFECT_RETURN_EXILED_WITH_AT_RANDOM = defineRule<Clauses>({
  id: 'effect.return-exiled-with-at-random',
  family: 'effect',
  leading: ['return', 'put', 'choose'],
  cites: [
    'CR 607.2a (Linked Abilities)',
    'CR 701.13 (Exile)',
    'CR 400.3 (General)',
    'CR 108.3 (Owners)',
  ],
  examples: [
    "return a card exiled with ~ at random to its owner's hand",
    "return a card exiled with it at random to its owner's hand",
    // Wall of Mourning (2021-09-24 ruling): the card is picked at random, not chosen.
    "put a card exiled with ~ into its owner's hand",
    "put a card exiled with it into its owner's hand",
    // Gorex, the Tombshell (CR 607.2a, 701.13): the card is chosen at random by the game, said before the put.
    "choose a card at random exiled with ~ and put that card into its owner's hand",
    "choose a card at random exiled with it and put that card into its owner's hand",
  ],
  rejects: [
    "return a card exiled with ~ to its owner's hand",
    "return target card exiled with ~ at random to its owner's hand",
    "return each card exiled with ~ at random to its owner's hand",
    "return two cards exiled with ~ at random to its owner's hand",
    "return a card exiled with ~ at random to its owner's graveyard",
    'return a card exiled with ~ at random to your hand',
    "return a card exiled with target creature at random to its owner's hand",
    "return a card exiled with ~ at random to its owner's hand and draw a card",
    "return a card exiled with ~ at random to its owner's hand.",
    "put a card exiled with ~ into its owner's graveyard",
    "put two cards exiled with ~ into its owner's hand",
    'put a card exiled with ~ into your hand',
    "put a card exiled with ~ into its owner's hand and draw a card",
    "put a card exiled with ~ into its owner's hand.",
    "choose a card exiled with ~ and put that card into its owner's hand",
    "choose a card at random exiled with ~ and put it into its owner's hand",
    'choose a card at random exiled with ~ and put that card into your hand',
    "choose two cards at random exiled with ~ and put those cards into their owner's hand",
    "choose a card at random exiled with target creature and put that card into its owner's hand",
  ],
  parse: single(
    'effect.return-exiled-with-at-random',
    spanned(
      pattern(
        new RegExp(
          `(?:return a card exiled with (?:~|it) at random to its owner['\u2019]s hand|put a card exiled with (?:~|it) into its owner['\u2019]s hand|choose a card at random exiled with (?:~|it) and put that card into its owner['\u2019]s hand)${BOUNDARY}(?!['\u2019])(?!\\s+(?:and|then)\\b)`,
          'iu',
        ),
      ),
    ),
    () => ({ verb: 'returnExiledWithAtRandom', args: {} }),
  ),
});

export const EXILED_WITH_EFFECT_RULES = [
  EFFECT_RETURN_EXILED_WITH_AT_RANDOM,
  EFFECT_MAY_PLAY_WHILE_EXILED,
  EFFECT_PUT_THEM_OWNERS_GRAVEYARD,
  EFFECT_RETURN_THOSE_CARDS_OWNERS_CONTROL,
  EFFECT_RETURN_UP_TO_X_EXILED_WITH_TO_HANDS,
  EFFECT_EXILE_THEM_AGAIN,
];
