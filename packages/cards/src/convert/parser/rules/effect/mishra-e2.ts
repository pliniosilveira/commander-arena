/**
 * Effect rules of group E2 of the Mishra deck: the exile of a nonland card at random from the graveyard whose copy is cast free (Wondrous Crucible), and the reveal of the top cards from
 * which noncreature artifact cards are put onto the battlefield under a mana value cap (Smelting Vat).
 */
import { fail, pattern } from '../../combinators';
import { defineRule } from '../registry';
import { type Clauses, makeClause } from './operands';

const BOUNDARY = '(?![\\p{L}\\p{N}])';

/**
 * `effect.exile-nonland-at-random-copy-cast`: "Exile a nonland card at random from your graveyard. Copy it. You may cast the copy without paying its mana cost." (CR 701.13, 707.12, 608.2g,
 * 118.9): one nonland card of the graveyard of the controller is picked by the game's generator and exiled, and the controller may cast a copy of it without paying its mana cost. The three
 * sentences are one instruction (`segment.ts` keeps them together). Not read: a card with a type, another graveyard, more than one card, "at random" left out, a copy that is not cast, a
 * cost, "it" cast instead of the copy.
 */
export const EFFECT_EXILE_NONLAND_AT_RANDOM_COPY_CAST = defineRule<Clauses>({
  id: 'effect.exile-nonland-at-random-copy-cast',
  family: 'effect',
  leading: ['exile'],
  cites: [
    'CR 701.13 (Exile)',
    'CR 707.12 (Copying Objects)',
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 118.9 (Alternative Costs)',
  ],
  examples: [
    'exile a nonland card at random from your graveyard. copy it. you may cast the copy without paying its mana cost',
  ],
  rejects: [
    'exile a nonland card at random from your graveyard',
    'exile a nonland card at random from your graveyard. copy it',
    'exile a nonland card at random from your graveyard. copy it. you may cast the copy',
    'exile a nonland card at random from your graveyard. copy it. you may cast the copy by paying its mana cost',
    'exile a nonland card at random from your graveyard. copy it. you may cast it without paying its mana cost',
    'exile a nonland card from your graveyard. copy it. you may cast the copy without paying its mana cost',
    'exile a card at random from your graveyard. copy it. you may cast the copy without paying its mana cost',
    "exile a nonland card at random from an opponent's graveyard. copy it. you may cast the copy without paying its mana cost",
    'exile two nonland cards at random from your graveyard. copy it. you may cast the copy without paying its mana cost',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.exile-nonland-at-random-copy-cast';
    const r = pattern(
      new RegExp(
        `exile a nonland card at random from your graveyard\\. copy it\\. you may cast the copy without paying its mana cost${BOUNDARY}`,
        'iu',
      ),
    )(ctx, pos);
    if (!r.ok) return fail(ctx, pos);
    return {
      ok: true,
      value: [makeClause(id, 'exileNonlandAtRandomCopyCast', {}, { start: pos, end: r.pos })],
      pos: r.pos,
    };
  },
});

const COUNT_WORDS = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const countOf = (word: string): number =>
  /^\d+$/.test(word) ? Number(word) : COUNT_WORDS.indexOf(word.toLowerCase()) + 2;

/**
 * `effect.reveal-put-total-sacrificed`: "reveal the top eight cards of your library. put up to two noncreature artifact cards with total mana value less than or equal to the sacrificed
 * artifact's mana value from among them onto the battlefield and the rest on the bottom of your library in a random order" (Smelting Vat, CR 701.20a, 202.3, 608.2h, 113.7a, 401.4): the
 * controller reveals the top cards, chooses at most that many noncreature artifact cards whose mana values add up to no more than the mana value the permanent sacrificed to pay the cost had
 * (last-known information), puts them onto the battlefield, and the rest go on the bottom in a random order. The two sentences are one instruction (`segment.ts`). The engine's
 * `lookAtTop` of a reveal with `take.totalManaValueAtMost`. Not read: another kind of card, "any number", the hand, the graveyard, a limit that is not the sacrificed permanent's mana value,
 * another library, a number of cards taken that is less than 2 or more than the number revealed.
 */
export const EFFECT_REVEAL_PUT_TOTAL_SACRIFICED = defineRule<Clauses>({
  id: 'effect.reveal-put-total-sacrificed',
  family: 'effect',
  leading: ['reveal'],
  cites: [
    'CR 701.20 (Reveal)',
    'CR 202.3 (Mana Value)',
    'CR 608.2h (Resolving Spells and Abilities)',
    'CR 113.7a (Characteristics of Objects)',
    'CR 401.4 (Library)',
  ],
  examples: [
    'reveal the top eight cards of your library. put up to two noncreature artifact cards with total mana value less than or equal to the sacrificed artifact’s mana value from among them onto the battlefield and the rest on the bottom of your library in a random order',
  ],
  rejects: [
    'reveal the top eight cards of your library. put up to two noncreature artifact cards with total mana value less than or equal to the sacrificed artifact’s mana value from among them onto the battlefield',
    'reveal the top eight cards of your library. put up to two noncreature artifact cards with total mana value less than or equal to the sacrificed artifact’s mana value from among them into your hand and the rest on the bottom of your library in a random order',
    'reveal the top eight cards of your library. put up to two artifact cards with total mana value less than or equal to the sacrificed artifact’s mana value from among them onto the battlefield and the rest on the bottom of your library in a random order',
    'reveal the top eight cards of your library. put up to two noncreature artifact cards with mana value less than or equal to the sacrificed artifact’s mana value from among them onto the battlefield and the rest on the bottom of your library in a random order',
    'reveal the top eight cards of your library. put up to two noncreature artifact cards with total mana value less than or equal to the sacrificed artifact’s mana value from among them onto the battlefield and the rest into your graveyard',
    'reveal the top card of your library. put up to two noncreature artifact cards with total mana value less than or equal to the sacrificed artifact’s mana value from among them onto the battlefield and the rest on the bottom of your library in a random order',
    'reveal the top two cards of your library. put up to three noncreature artifact cards with total mana value less than or equal to the sacrificed artifact’s mana value from among them onto the battlefield and the rest on the bottom of your library in a random order',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.reveal-put-total-sacrificed';
    const r = pattern(
      /reveal the top (\w+|\d+) cards of your library\. put up to (\w+|\d+) noncreature artifact cards with total mana value less than or equal to the sacrificed artifact['’]s mana value from among them onto the battlefield and the rest on the bottom of your library in a random order(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const looked = countOf(r.value[1] ?? '');
    const most = countOf(r.value[2] ?? '');
    if (!Number.isSafeInteger(looked) || looked < 2 || most < 2 || most > looked) {
      return fail(ctx, pos);
    }
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [
        makeClause(
          id,
          'revealPutTotalSacrificed',
          {
            count: { kind: 'number', value: looked, span },
            most: { kind: 'number', value: most, span },
          },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

export const MISHRA_E2_EFFECT_RULES = [
  EFFECT_EXILE_NONLAND_AT_RANDOM_COPY_CAST,
  EFFECT_REVEAL_PUT_TOTAL_SACRIFICED,
];
