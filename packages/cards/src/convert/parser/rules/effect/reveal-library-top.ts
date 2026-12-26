/**
 * Effect rules of the Subjective Reality deck (issue 209): reveals of the top of the controller's library. "Reveal cards ... until you reveal a nonland card, then put all cards revealed
 * this way into your hand" (Treasure Hunt), "Reveal the top card of your library. You may play that card without paying its mana cost. If you don't, exile it." (Djinn of Wishes) and
 * "Reveal the top four cards of your library. You may put a creature card from among them onto the battlefield. It gains "...". Then put the rest ..." (Aethermage's Touch). The
 * lowerings are in `lower/reveal-library-top.ts`.
 *
 * Also `effect.exile-top-until-taken` (Tainted Pact): the loop that exiles the top card until the controller takes one or a name repeats.
 */
import { choice, literal, map, optional, pattern, sequence } from '../../combinators';
import type { IrArg, IrNoun } from '../../ir/types';
import { defineRule, family, quietly } from '../registry';
import { readQuotedAbility } from '../static/quoted';
import { flag } from './dragons';
import { AT_LEAST_TWO, TAKEN_CARD } from './library';
import { type Clauses, makeClause, single } from './operands';

/** Nothing joins another instruction to the end of the phrase: an instruction after it would be read with it, which these rules do not. */
const NO_MORE = /(?![\p{L}\p{N}])(?!\s*(?:,|and\b|then\b))/u;

/**
 * `effect.reveal-until-all-hand`: "reveal cards from the top of your library until you reveal a nonland card, then put all cards revealed this way into your hand" (Treasure Hunt;
 * CR 701.20a: the cards are revealed one at a time until one of the kind shows up, the library to its end when none does; CR 608.2c). Every card revealed, the one found included,
 * goes into the hand. The engine's `revealUntil` with `put: 'hand'` and `rest: 'hand'`. Not read: another player's library, another place, "the rest", a count of cards.
 */
export const EFFECT_REVEAL_UNTIL_ALL_HAND = defineRule<Clauses>({
  id: 'effect.reveal-until-all-hand',
  family: 'effect',
  leading: ['reveal'],
  cites: ['CR 701.20a (Reveal)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: [
    'reveal cards from the top of your library until you reveal a nonland card, then put all cards revealed this way into your hand',
    'reveal cards from the top of your library until you reveal a creature card, then put all cards revealed this way into your hand',
  ],
  rejects: [
    'reveal cards from the top of your library until you reveal a nonland card',
    'reveal cards from the top of your library until you reveal a nonland card, then put all cards revealed this way into your graveyard',
    'reveal cards from the top of your library until you reveal a nonland card, then put that card into your hand',
    "reveal cards from the top of target player's library until you reveal a nonland card, then put all cards revealed this way into your hand",
    'reveal cards from the top of your library until you reveal two nonland cards, then put all cards revealed this way into your hand',
    'reveal cards from the top of your library until you reveal a nonland card, then put all cards revealed this way into your hand and draw a card',
  ],
  parse: single(
    'effect.reveal-until-all-hand',
    sequence(
      literal('reveal cards from the top of your library until you reveal '),
      family<IrNoun>('noun', { only: ['noun.library-card'] }),
      literal(', then put all cards revealed this way into your hand'),
      pattern(NO_MORE),
    ),
    ([, card]) => ({
      verb: 'revealUntilAllHand',
      args: { card: { ...card, upTo: false, plural: false } },
    }),
  ),
});

const TAKE_ID = 'effect.exile-top-until-taken';
const TAKE_TEXT =
  'exile the top card of your library. you may put that card into your hand unless it has the same name as another card exiled this way. repeat this process until you put a card into your hand or you exile two cards with the same name, whichever comes first';

/**
 * `effect.exile-top-until-taken` (Tainted Pact; CR 701.13, 608.2d, 201.2): the whole loop, three sentences the segmenter keeps together. The engine's `exileTopOrTake`. Not read: another
 * library, another number of cards, another place for the card, another end of the loop.
 */
export const EFFECT_EXILE_TOP_UNTIL_TAKEN = defineRule<Clauses>({
  id: TAKE_ID,
  family: 'effect',
  leading: ['exile'],
  cites: ['CR 701.13 (Exile)', 'CR 608.2d (Resolving Spells and Abilities)', 'CR 201.2 (Name)'],
  examples: [
    'exile the top card of your library. You may put that card into your hand unless it has the same name as another card exiled this way. Repeat this process until you put a card into your hand or you exile two cards with the same name, whichever comes first',
  ],
  rejects: [
    'exile the top card of your library',
    'exile the top card of your library. You may put that card into your hand',
    'exile the top card of your library. You may put that card into your hand unless it has the same name as another card exiled this way',
    'exile the top card of your library. You may put that card onto the battlefield unless it has the same name as another card exiled this way. Repeat this process until you put a card into your hand or you exile two cards with the same name, whichever comes first',
    'exile the top card of your library. You may put that card into your hand unless it has the same name as another card exiled this way. Repeat this process until you put a card into your hand or you exile three cards with the same name, whichever comes first',
  ],
  parse: single(
    TAKE_ID,
    pattern(new RegExp(`${TAKE_TEXT.replaceAll('.', '\\.')}(?![\\p{L}\\p{N}])(?![^.])`, 'iu')),
    () => ({ verb: 'exileTopUntilTaken', args: {} }),
  ),
});

const PLAY_ID = 'effect.reveal-top-play-free';

/**
 * `effect.reveal-top-play-free`: "reveal the top card of your library. You may play that card without paying its mana cost. If you don't, exile it." (Djinn of Wishes; CR 701.20a: the
 * card is revealed and stays on top; CR 608.2g: it is played as the effect resolves, a spell with no timing restriction and no mana cost paid; CR 305.1, 305.2: a land is played as the
 * controller's land play, only on their turn with a land play left; CR 608.2c: "if you don't" is that it was not played). Three sentences the segmenter keeps together. "Cast" in place of
 * "play" offers no land, and "put it into your hand" in place of "exile it" is the other place for the card not played. Not read: another library, more than one card, another place.
 */
export const EFFECT_REVEAL_TOP_PLAY_FREE = defineRule<Clauses>({
  id: PLAY_ID,
  family: 'effect',
  leading: ['reveal'],
  cites: [
    'CR 701.20a (Reveal)',
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 305.1 (Lands)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    "reveal the top card of your library. You may play that card without paying its mana cost. If you don't, exile it",
    "reveal the top card of your library. You may cast that card without paying its mana cost. If you don't, put it into your hand",
    'reveal the top card of your library. You may play it without paying its mana cost. If you don’t, exile it',
  ],
  rejects: [
    'reveal the top card of your library. You may play that card without paying its mana cost',
    "reveal the top card of your library. You may play that card. If you don't, exile it",
    "reveal the top card of your library. You may play that card without paying its mana cost. If you don't, put it on the bottom of your library",
    "reveal the top two cards of your library. You may play that card without paying its mana cost. If you don't, exile it",
    "reveal the top card of target player's library. You may play that card without paying its mana cost. If you don't, exile it",
    "reveal the top card of your library. You may play that card without paying its mana cost. If you don't, exile it and draw a card",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /reveal the top card of your library\. you may (play|cast) (?:that card|it) without paying its mana cost\. if you don['’]t, (exile it|put it into your hand)(?![\p{L}\p{N}])(?!\s*(?:,|and\b|then\b))/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const play = (r.value[1] ?? '').toLowerCase() === 'play';
    const hand = (r.value[2] ?? '').toLowerCase().startsWith('put');
    return {
      ok: true,
      value: [
        makeClause(
          PLAY_ID,
          'revealTopPlayFree',
          { play: flag(PLAY_ID, play, span), elseHand: flag(PLAY_ID, hand, span) },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

const ONTO_ID = 'effect.reveal-put-onto';

/**
 * `effect.reveal-put-onto`: "reveal the top four cards of your library. You may put a creature card from among them onto the battlefield. It gains "At the beginning of your end step,
 * return ~ to its owner's hand." Then put the rest of the cards revealed this way on the bottom of your library in any order" (Aethermage's Touch; CR 701.20a: every card is shown to
 * every player; CR 608.2d: the controller chooses as the effect resolves; CR 401.4: the order of the cards put on the bottom; CR 611.2a, 613.1f: the ability the permanent gains is
 * for as long as it stays on the battlefield). Three sentences the segmenter keeps together. The sentence of the ability is optional; the rest go on the bottom in any order or in a
 * random order. Not read: one card revealed, "into your hand", another place for the rest, a keyword in place of the quoted ability.
 */
export const EFFECT_REVEAL_PUT_ONTO = defineRule<Clauses>({
  id: ONTO_ID,
  family: 'effect',
  leading: ['reveal'],
  cites: [
    'CR 701.20a (Reveal)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 401.4 (Library)',
    'CR 611.2a (Continuous Effects)',
  ],
  examples: [
    'reveal the top four cards of your library. You may put a creature card from among them onto the battlefield. It gains "At the beginning of your end step, return ~ to its owner\'s hand." Then put the rest of the cards revealed this way on the bottom of your library in any order',
    'reveal the top four cards of your library. You may put a creature card from among them onto the battlefield. Put the rest on the bottom of your library in any order',
    'reveal the top five cards of your library. You may put a land card from among them onto the battlefield tapped. Then put the rest on the bottom of your library in a random order',
  ],
  rejects: [
    'reveal the top four cards of your library. You may put a creature card from among them onto the battlefield',
    'reveal the top card of your library. You may put a creature card from among them onto the battlefield. Put the rest on the bottom of your library in any order',
    'reveal the top four cards of your library. You may put a creature card from among them into your hand. Put the rest on the bottom of your library in any order',
    'reveal the top four cards of your library. You may put a creature card from among them onto the battlefield. Put the rest into your graveyard',
    'reveal the top four cards of your library. You may put a creature card from among them onto the battlefield. It gains haste. Then put the rest on the bottom of your library in any order',
    "reveal the top four cards of target player's library. You may put a creature card from among them onto the battlefield. Put the rest on the bottom of your library in any order",
  ],
  parse: single(
    ONTO_ID,
    sequence(
      literal('reveal the top '),
      AT_LEAST_TWO,
      literal(' cards of your library. you may put '),
      TAKEN_CARD,
      literal(' from among them onto the battlefield'),
      optional(
        map(literal(' tapped'), () => true as const),
        false as boolean,
      ),
      optional(
        map(
          sequence(literal('. it gains '), (ctx, pos) =>
            readQuotedAbility(ctx, pos, { mana: false }),
          ),
          ([, quoted]) => quoted,
        ),
        null,
      ),
      pattern(
        /\.? (?:then )?put the rest(?: of the cards revealed this way)? on the bottom of your library in /iu,
      ),
      choice(
        map(literal('a random order'), () => false as boolean),
        map(literal('any order'), () => true as boolean),
      ),
      pattern(NO_MORE),
    ),
    ([, count, , take, , tapped, quoted, , chosenOrder]) => {
      const args: Record<string, IrArg> = {
        count,
        take,
        tapped: flag(ONTO_ID, tapped, take.span),
        chosenOrder: flag(ONTO_ID, chosenOrder, take.span),
      };
      if (quoted !== null) args.quoted = quoted;
      return { verb: 'revealPutOnto', args };
    },
  ),
});

export const REVEAL_LIBRARY_TOP_EFFECT_RULES = [
  EFFECT_EXILE_TOP_UNTIL_TAKEN,
  EFFECT_REVEAL_UNTIL_ALL_HAND,
  EFFECT_REVEAL_TOP_PLAY_FREE,
  EFFECT_REVEAL_PUT_ONTO,
].map(quietly);
