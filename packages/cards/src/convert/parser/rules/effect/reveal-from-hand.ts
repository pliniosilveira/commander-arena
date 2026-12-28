/**
 * Effect rule of Vault 21: House Gambit: reveal up to some cards of a kind from your hand.
 */
import { fail, literal, map, pattern, satisfy, sequence } from '../../combinators';
import type { IrAmount, IrFilter, IrNoun } from '../../ir/types';
import { quantity } from '../amount/index';
import { defineRule, quietly, spanned } from '../registry';
import { flag } from './dragons';
import { type Clauses, makeClause } from './operands';

const REVEAL_ID = 'effect.reveal-up-to-cards-from-your-hand';

/**
 * `effect.reveal-up-to-cards-from-your-hand`: "reveal up to five nonland cards from your hand" (Vault 21: House Gambit; CR 701.20a, 701.20b, 608.2d): the controller chooses that many
 * cards, or fewer, none included, of the kind the text names (any card, or a nonland card) from their hand and shows them to every player; they stay in the hand and are what "those
 * cards" and "revealed this way" name afterwards. The engine's `handCards` with `upTo`, `reveal` and, for "nonland", a `filter`. Not read: a number of one in the plural, another kind of
 * card, another player's hand, a trailing instruction.
 */
export const EFFECT_REVEAL_UP_TO_CARDS_FROM_HAND = defineRule<Clauses>({
  id: REVEAL_ID,
  family: 'effect',
  leading: ['reveal'],
  cites: [
    'CR 701.20a (Reveal)',
    'CR 701.20b (Reveal)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    'reveal up to five nonland cards from your hand',
    'reveal up to three cards from your hand',
    'reveal up to two nonland cards from your hand',
  ],
  rejects: [
    'reveal up to one cards from your hand',
    'reveal up to five creature cards from your hand',
    'reveal up to five nonland cards from their hand',
    'reveal up to five nonland cards from your graveyard',
    'reveal up to five nonland cards from your hand and discard them',
    'reveal up to five nonland cards from your hand, then draw a card',
    'reveal five nonland cards from your hand',
    'reveal up to cards from your hand',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('reveal up to '),
      spanned(satisfy(quantity, (n) => n >= 2)),
      map(
        pattern(/ (nonland )?cards from your hand(?![\p{L}\p{N}])(?!,| and\b| then\b)/iu),
        (m) => m[1] !== undefined,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, counted, nonland] = r.value;
    const count: IrAmount = { kind: 'number', value: counted.value, span: counted.span };
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [
        makeClause(
          REVEAL_ID,
          'revealUpToFromHand',
          { count, nonland: flag(REVEAL_ID, nonland, span) },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

const REVEAL_ANY_ID = 'effect.reveal-any-number-of-cards-in-your-hand';

/** The kind of card a reveal from the hand may ask for: a color, a card type, or "nonland" (the words before " card"), and its filter as the grammar's own words. */
const REVEAL_ANY_KINDS: Readonly<Record<string, IrFilter>> = {
  white: { raw: 'white', colors: ['white'] },
  blue: { raw: 'blue', colors: ['blue'] },
  black: { raw: 'black', colors: ['black'] },
  red: { raw: 'red', colors: ['red'] },
  green: { raw: 'green', colors: ['green'] },
  nonland: { raw: 'nonland', notTypes: ['land'] },
  creature: { raw: 'creature', types: ['creature'] },
  artifact: { raw: 'artifact', types: ['artifact'] },
  enchantment: { raw: 'enchantment', types: ['enchantment'] },
  instant: { raw: 'instant', types: ['instant'] },
  sorcery: { raw: 'sorcery', types: ['sorcery'] },
  planeswalker: { raw: 'planeswalker', types: ['planeswalker'] },
};
const REVEAL_ANY_KIND_SOURCE = Object.keys(REVEAL_ANY_KINDS).join('|');

/**
 * `effect.reveal-any-number-of-cards-in-your-hand`: "reveal X black cards in your hand", "reveal any number of creature cards from your hand" and "reveal a red card in your hand"
 * (Nightshade Assassin; CR 701.20a, 701.20b, 107.3, 608.2d): the controller chooses, as the instruction runs, how many of the cards of that kind to show to every player, none
 * to all (X and "any number of") or none or one ("a"); the cards stay in the hand, and "X" and "If you do" after the offer read how many were shown. The engine's `handCards` with `anyNumber`
 * (or `upTo` of one), `reveal` and a filter of the hand. Not read: a hand that is not the controller's, an exact number, another zone, a trailing instruction.
 */
export const EFFECT_REVEAL_ANY_NUMBER_OF_CARDS_IN_HAND = defineRule<Clauses>({
  id: REVEAL_ANY_ID,
  family: 'effect',
  leading: ['reveal'],
  cites: [
    'CR 701.20a (Reveal)',
    'CR 701.20b (Reveal)',
    'CR 107.3 (X)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    'reveal X black cards in your hand',
    'reveal X creature cards from your hand',
    'reveal X cards in your hand',
    'reveal any number of nonland cards from your hand',
    'reveal a black card in your hand',
    'reveal an artifact card from your hand',
  ],
  rejects: [
    "reveal X black cards in target player's hand",
    'reveal X black cards in their hand',
    'reveal X black cards in your graveyard',
    'reveal two black cards in your hand',
    'reveal a black card in your hand and discard it',
    'reveal X black cards in your hand, then draw a card',
    'reveal X black cards in your hand then draw a card',
    'reveal a black card',
    'reveal X black card in your hand',
    'reveal a black cards in your hand',
    'reveal X black creature cards in your hand',
  ],
  parse: (ctx, pos) => {
    const head = pattern(/reveal (?:(X|any number of) |(an? ))/iu)(ctx, pos);
    if (!head.ok) return head;
    const plural = head.value[2] === undefined;
    const kind = pattern(
      new RegExp(
        `(?:(${REVEAL_ANY_KIND_SOURCE}) )?${plural ? 'cards' : 'card'} (?:in|from) your hand`,
        'iu',
      ),
    )(ctx, head.pos);
    if (!kind.ok) return kind;
    const tail = pattern(/(?![\p{L}\p{N}])(?!,| and\b| then\b| or\b)/iu)(ctx, kind.pos);
    if (!tail.ok) return tail;
    const span = { start: pos, end: kind.pos };
    const filter: IrFilter | undefined =
      kind.value[1] === undefined ? { raw: 'card' } : REVEAL_ANY_KINDS[kind.value[1].toLowerCase()];
    if (filter === undefined) return fail(ctx, pos);
    const objects: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter,
      upTo: false,
      plural,
      other: false,
      ...(plural ? { count: { kind: 'x', span } as IrAmount, anyNumber: true as const } : {}),
      span,
      rule: REVEAL_ANY_ID,
    };
    return {
      ok: true,
      value: [makeClause(REVEAL_ANY_ID, 'revealAnyFromHand', { objects }, span)],
      pos: kind.pos,
    };
  },
});

export const REVEAL_FROM_HAND_EFFECT_RULES = [
  EFFECT_REVEAL_UP_TO_CARDS_FROM_HAND,
  EFFECT_REVEAL_ANY_NUMBER_OF_CARDS_IN_HAND,
].map(quietly);
