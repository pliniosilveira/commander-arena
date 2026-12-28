/**
 * Effect rules of stage P34 (D-151, D-152), the first half (the second is dragons-more.ts): exiling the top cards of the library and playing
 * them for a while (CR 701.13, 601.2, 305.1), an additional combat phase (CR 500.8), and Discover and the other ways to exile cards until a
 * card is found and cast it (CR 701.57). Each says what the text says; what the engine can run is the lowering's business.
 */
import {
  choice,
  fail,
  literal,
  map,
  optional,
  pattern,
  satisfy,
  sequence,
} from '../../combinators';
import type { IrAmount, IrArg, IrDuration, IrFlag, IrNoun, IrToken, Span } from '../../ir/types';
import { quantity } from '../amount/index';
import { FOR_EACH_TAIL, scaled } from '../amount/scaled';
import { defineRule, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

export const BOUNDARY = '(?![\\p{L}\\p{N}])';

export function flag(rule: string, value: boolean, span: Span): IrFlag {
  return { kind: 'flag', value, span, rule };
}

export function number(value: number, span: Span): IrAmount {
  return { kind: 'number', value, span };
}

const AFTER_OWN_SHUFFLE = /(?:^|: |\. )shuffle your library, then $/iu;

/**
 * `effect.exile-top`: "exile the top card of your library", "exile the top two cards of your library", "exile the top X cards of your
 * library" (CR 701.13, 401: the controller exiles the cards one after the other, face up). The cards are what "that card", "those cards" and
 * "those cards that are still exiled" name afterwards. Only your own library, two or more cards in the plural.
 */
export const EFFECT_EXILE_TOP = defineRule<Clauses>({
  id: 'effect.exile-top',
  family: 'effect',
  leading: ['exile'],
  cites: ['CR 701.13 (Exile)', 'CR 401.1 (Library)', 'CR 400.7 (General)'],
  examples: [
    'exile the top card of your library',
    'exile the top two cards of your library',
    'exile the top X cards of your library',
    'exile the top 3 cards of your library',
    // Lorehold Spirit deck, group 2 (issue 86): the count of "for each", as "draw a card for each ..." has it.
    'exile the top card of your library for each present vote',
    'exile the top two cards of your library for each present vote',
  ],
  rejects: [
    'exile the top card of target player’s library',
    'exile the top card of each player’s library',
    'exile the top card of your library face down',
    'exile the top one cards of your library',
    'exile the top two card of your library',
    'exile the top cards of your library',
    'exile top card of your library',
    'exile the top card of your graveyard',
    'exile the top 0 cards of your library',
    'exile the top card of your library and draw a card',
    'exile the top X cards of your library for each present vote',
    'exile the top card of your library for each',
    'exile the top card of your library for each vote',
    'exile the top X cards',
    'Draw a card, then exile the top X cards',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.exile-top';
    const head = literal('exile the top ')(ctx, pos);
    if (!head.ok) return head;
    const counted = spanned(
      choice<number | 'x'>(
        map(pattern(new RegExp(`card${BOUNDARY}`, 'iu')), () => 1),
        map(
          sequence(
            satisfy(quantity, (n) => n >= 2),
            pattern(new RegExp(` cards${BOUNDARY}`, 'iu')),
          ),
          ([n]) => n,
        ),
        map(pattern(new RegExp(`X cards${BOUNDARY}`, 'u')), () => 'x' as const),
      ),
    )(ctx, head.pos);
    if (!counted.ok) return counted;
    const said = pattern(new RegExp(` of your library${BOUNDARY}`, 'iu'))(ctx, counted.pos);
    // CR 401.1, 608.2c: right after "Shuffle your library, then" the cards are the top of that library.
    const elided = !said.ok && AFTER_OWN_SHUFFLE.test(ctx.text.slice(0, pos));
    if (!said.ok && !elided) return said;
    const tail = said.ok ? said : { pos: counted.pos };
    const { value, span } = counted.value;
    const base: IrAmount = value === 'x' ? { kind: 'x', span } : number(value, span);
    // Lorehold group 2 (CR 608.2c): "... of your library for each present vote": the count of "for each" is the number, times the quantity when it is more than one. An X is not multiplied.
    const each = optional(FOR_EACH_TAIL, null)(ctx, tail.pos);
    if (!each.ok) return each;
    const count = each.value === null ? base : scaled(base, each.value);
    if (count === null) return fail(ctx, tail.pos);
    return {
      ok: true,
      value: [makeClause(id, 'exileTop', { count }, { start: pos, end: each.pos })],
      pos: each.pos,
    };
  },
});

const TARGET_HALF_LIBRARY = new RegExp(
  `target (opponent|player) exiles the top half of their library, rounded (up|down)${BOUNDARY}`,
  'iu',
);

/**
 * `effect.target-player-exiles-half-library`: "target opponent exiles the top half of their library, rounded up" (Ulamog, the Defiler; CR 701.13, 401.1, 107.1a): the player
 * the ability targets exiles that many cards from the top of their own library, the half counted as the instruction runs. Not read: a player who is not a target, another share, a
 * rounding that is not said, cards put face down.
 */
export const EFFECT_TARGET_EXILES_HALF_LIBRARY = defineRule<Clauses>({
  id: 'effect.target-player-exiles-half-library',
  family: 'effect',
  leading: ['target'],
  cites: ['CR 701.13 (Exile)', 'CR 401.1 (Library)', 'CR 107.1a (Numbers and Symbols)'],
  examples: [
    'target opponent exiles the top half of their library, rounded up',
    'target player exiles the top half of their library, rounded down',
  ],
  rejects: [
    'target opponent exiles the top half of their library',
    'target opponent exiles the top third of their library, rounded up',
    'each opponent exiles the top half of their library, rounded up',
    'exile the top half of your library, rounded up',
    'target opponent exiles the top half of their library, rounded sideways',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.target-player-exiles-half-library';
    const r = spanned(pattern(TARGET_HALF_LIBRARY))(ctx, pos);
    if (!r.ok) return r;
    const wanted = (r.value.value[1] ?? '').toLowerCase();
    const word = `target ${wanted}`;
    const span = { start: pos, end: r.pos };
    const player: IrNoun = {
      kind: 'noun',
      det: 'target',
      filter: { player: wanted === 'opponent' ? 'opponent' : 'any', raw: word },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos + word.length },
      rule: id,
    };
    const count: IrAmount = {
      kind: 'half',
      of: { kind: 'cardsInLibraryOf', of: player, span },
      round: (r.value.value[2] ?? '').toLowerCase() as 'down' | 'up',
      span,
    };
    return {
      ok: true,
      value: [makeClause(id, 'exileTop', { count, from: player }, span)],
      pos: r.pos,
    };
  },
});

/** The cards an earlier instruction exiled: "that card", "those cards", "it", "them". */
// Stage P63 (D-216): "You may play the exiled card this turn." (Expressive Iteration: the card its own instruction exiled).
const THOSE_CARDS = pattern(
  new RegExp(
    `(?:that card|those cards|the exiled cards?|cards exiled this way|it|them)${BOUNDARY}`,
    'iu',
  ),
);

/** "spells from among those exiled cards" (Exit from Exile deck): the spells among the cards an earlier instruction exiled; with "cast" it is a permission to cast only. */
const AMONG_SPELLS_TEXT = 'spells from among those exiled cards';
const SPELLS_FROM_AMONG = pattern(new RegExp(`${AMONG_SPELLS_TEXT}${BOUNDARY}`, 'iu'));

/** "without paying its mana cost", "without paying their mana costs" (CR 118.9): the engine's `free` of a play permission. */
const FREE_TAIL = pattern(new RegExp(` without paying (?:its|their) mana costs?${BOUNDARY}`, 'iu'));

/**
 * `effect.may-play`: "You may play that card this turn.", "Until the end of your next turn, you may play those cards.", "You may play those
 * cards until your next end step." (CR 601.2, 305.1, 611.2a: until the moment named, the player may play the cards the instruction before it
 * exiled, a land as a land drop and a spell by casting it, as though they were in their hand). The permission has one duration, said first
 * or last. The cards are those of an earlier "exile": the lowering refuses it after anything else. Since Lorehold group 1 "cast" says the same of casting only: "you may cast it this
 * turn" (CR 601.2, 305.1: a land card is no spell, so it is not cast and is not played), the engine's `mayPlay` with `castOnly`.
 */
export const EFFECT_MAY_PLAY = defineRule<Clauses>({
  id: 'effect.may-play',
  family: 'effect',
  leading: ['you', 'play', 'cast', 'until'],
  cites: [
    'CR 601.2 (Casting Spells)',
    'CR 305.1 (Lands)',
    'CR 611.2a (Continuous Effects)',
    'CR 701.13 (Exile)',
  ],
  examples: [
    'you may play that card this turn',
    'play that card this turn',
    'you may play it this turn',
    'you may play the exiled card this turn',
    'until the end of your next turn, you may play those cards',
    'until end of turn, you may play that card',
    'you may play those cards until your next end step',
    'until your next end step, you may play those cards',
    'you may play those cards until the end of your next turn',
    'you may play cards exiled this way until the end of your next turn',
    'you may cast it this turn',
    'you may cast that card this turn',
    'cast that card this turn',
    'until the end of your next turn, you may cast those cards',
    'you may play cards exiled this way until the end of your next turn',
    'you may cast spells from among those exiled cards this turn',
    'until end of turn, you may cast spells from among those exiled cards',
    'you may play it this turn without paying its mana cost',
    'until the end of your next turn, you may play those cards without paying their mana costs',
  ],
  rejects: [
    'you may cast that card',
    'you may cast it without paying its mana cost',
    'you may cast target card this turn',
    'you may cast that card this turn and draw a card',
    'you may play that card',
    'you may play that card this turn until your next end step',
    'until end of turn, you may play that card this turn',
    'you may play that card until end of turn',
    'you may play target card this turn',
    'you may play those cards this turn and draw a card',
    'you may play that card next turn',
    'you may play lands this turn',
    'until the end of your next turn, you may play that card until your next end step',
    'until your next turn, you may play those cards',
    'until your next end step, you may play those cards until your next end step',
    'until your next end step you may play those cards',
    'you may play spells from among those exiled cards this turn',
    'you may play it without paying its mana cost this turn without paying its mana cost',
    'you may play it this turn without paying its mana cost and draw a card',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.may-play';
    const duration = (scope: IrDuration['scope'], span: Span): IrDuration => ({
      kind: 'duration',
      scope,
      span,
      rule: id,
    });
    const lead = spanned(
      optional(
        choice(
          map(pattern(/until the end of your next turn, /iu), () => 'untilEndOfNextTurn' as const),
          map(pattern(/until end of turn, /iu), () => 'untilEndOfTurn' as const),
          // Riveteers Charm: "Until your next end step, you may play those cards."
          map(pattern(/until your next end step, /iu), () => 'untilYourNextEndStep' as const),
        ),
        null,
      ),
    )(ctx, pos);
    if (!lead.ok) return lead;
    const body = sequence(
      optional(literal('you may '), null),
      choice(literal('play '), literal('cast ')),
      choice(THOSE_CARDS, SPELLS_FROM_AMONG),
    )(ctx, lead.pos);
    if (!body.ok) return body;
    // "cast" is a permission to cast only: a land card is not played (Lorehold group 1). So is "cast spells from among those exiled cards" (Exit from Exile deck).
    const among = body.value[2][0].toLowerCase() === AMONG_SPELLS_TEXT;
    if (among && body.value[1] !== 'cast ') return fail(ctx, lead.pos);
    const castOnly = body.value[1] === 'cast ' || among;
    const free1 = spanned(optional(FREE_TAIL, null))(ctx, body.pos);
    if (!free1.ok) return free1;
    const trail = spanned(
      optional(
        choice(
          map(pattern(new RegExp(` this turn${BOUNDARY}`, 'iu')), () => 'thisTurn' as const),
          map(
            pattern(new RegExp(` until your next end step${BOUNDARY}`, 'iu')),
            () => 'untilYourNextEndStep' as const,
          ),
          map(
            pattern(new RegExp(` until the end of your next turn${BOUNDARY}`, 'iu')),
            () => 'untilEndOfNextTurn' as const,
          ),
        ),
        null,
      ),
    )(ctx, free1.pos);
    if (!trail.ok) return trail;
    const free2 = spanned(optional(FREE_TAIL, null))(ctx, trail.pos);
    if (!free2.ok) return free2;
    // "without paying its mana cost" once, before or after the duration (CR 118.9).
    if (free1.value.value !== null && free2.value.value !== null) return fail(ctx, free2.pos);
    const free = free1.value.value !== null || free2.value.value !== null;
    const end = free2.pos;
    // Exactly one duration: said first or said last.
    const first = lead.value.value;
    const last = trail.value.value;
    if ((first === null) === (last === null)) return fail(ctx, body.pos);
    const scope = first ?? last;
    if (scope === null) return fail(ctx, body.pos);
    const span = first === null ? trail.value.span : lead.value.span;
    return {
      ok: true,
      value: [
        {
          ...makeClause(
            id,
            'mayPlay',
            {
              ...(castOnly ? { castOnly: flag(id, true, { start: pos, end }) } : {}),
              ...(free ? { free: flag(id, true, { start: pos, end }) } : {}),
            },
            { start: pos, end },
          ),
          duration: duration(scope, span),
        },
      ],
      pos: end,
    };
  },
});

/**
 * `effect.extra-combat`: "After this phase, there is an additional combat phase." (CR 500.8, 500.10: when the combat phase that is now
 * ending is over, one more follows it). Said in the ability of an attack, so that there is a combat phase to come after.
 */
export const EFFECT_EXTRA_COMBAT = defineRule<Clauses>({
  id: 'effect.extra-combat',
  family: 'effect',
  leading: ['after'],
  cites: ['CR 500.8 (Extra Turns)', 'CR 500.10 (Extra Turns)', 'CR 506.1 (Combat Phase)'],
  examples: [
    'after this phase, there is an additional combat phase',
    'After this phase, there is an additional combat phase',
  ],
  rejects: [
    'after this phase, there are two additional combat phases',
    'after this phase, there is an additional main phase',
    'there is an additional combat phase',
    'after this phase, there is an additional combat phase and draw a card',
    'after this turn, there is an additional combat phase',
    'after this phase there is an additional combat phase',
    'after this phase, there is an additional combat phase after that',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(new RegExp(`after this phase, there is an additional combat phase${BOUNDARY}`, 'iu')),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause('effect.extra-combat', 'extraCombat', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

/**
 * `effect.extra-combat-then-main`: "After this main phase, there is an additional combat phase followed by an additional main phase." (Seize the Day; CR 500.8, 505.1a: the
 * added main phase is a postcombat main phase). Said in the text of a sorcery, which resolves in a main phase (`validateCard`).
 */
export const EFFECT_EXTRA_COMBAT_THEN_MAIN = defineRule<Clauses>({
  id: 'effect.extra-combat-then-main',
  family: 'effect',
  leading: ['after'],
  cites: ['CR 500.8 (General)', 'CR 505.1a (Main Phase)'],
  examples: [
    'after this main phase, there is an additional combat phase followed by an additional main phase',
  ],
  rejects: [
    'after this phase, there is an additional combat phase followed by an additional main phase',
    'after this main phase, there is an additional combat phase',
    'after this main phase, there is an additional combat phase followed by two additional main phases',
    'after this main phase, there is an additional combat phase followed by an additional main phase and draw a card',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `after this main phase, there is an additional combat phase followed by an additional main phase${BOUNDARY}`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause('effect.extra-combat-then-main', 'extraCombatThenMain', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

/**
 * `effect.extra-combat-followed-by-main`: "there is an additional combat phase after this phase, followed by an additional main phase" (Overpowering Attack, after "If it's your main phase,"
 * which the condition of the sentence reads; CR 500.8, 505.1a). Said in the text of a sorcery (`validateCard`).
 */
export const EFFECT_EXTRA_COMBAT_FOLLOWED_BY_MAIN = defineRule<Clauses>({
  id: 'effect.extra-combat-followed-by-main',
  family: 'effect',
  leading: ['there'],
  cites: ['CR 500.8 (General)', 'CR 505.1a (Main Phase)'],
  examples: [
    'there is an additional combat phase after this phase, followed by an additional main phase',
  ],
  rejects: [
    'there is an additional combat phase after this phase',
    'there is an additional combat phase after this phase, followed by an additional upkeep step',
    'there are two additional combat phases after this phase, followed by an additional main phase',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `there is an additional combat phase after this phase, followed by an additional main phase${BOUNDARY}`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [
        makeClause('effect.extra-combat-followed-by-main', 'extraCombatThenMain', {}, r.value.span),
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.extra-combat-after-second-main`: "After the second main phase this turn, there's an additional combat phase followed by an additional main phase." (World at War; CR 500.8,
 * 505.1a: the added phases follow the turn's own postcombat main phase, whichever phase of the turn the sorcery resolves in). Said in the text of a sorcery (`validateCard`). Not read:
 * "this main phase", another phase ("the first main phase"), "there is" for "there's", no added main phase, or more than one.
 */
export const EFFECT_EXTRA_COMBAT_AFTER_SECOND_MAIN = defineRule<Clauses>({
  id: 'effect.extra-combat-after-second-main',
  family: 'effect',
  leading: ['after'],
  cites: ['CR 500.8 (General)', 'CR 505.1a (Main Phase)'],
  examples: [
    "after the second main phase this turn, there's an additional combat phase followed by an additional main phase",
    'after the second main phase this turn, there is an additional combat phase followed by an additional main phase',
  ],
  rejects: [
    'after this main phase, there is an additional combat phase followed by an additional main phase',
    'after the first main phase this turn, there is an additional combat phase followed by an additional main phase',
    'after the second main phase this turn, there is an additional combat phase',
    'after the second main phase, there is an additional combat phase followed by an additional main phase',
    'after the second main phase this turn, there are two additional combat phases followed by an additional main phase',
    'after the second main phase this turn, there is an additional combat phase followed by an additional main phase and draw a card',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `after the second main phase this turn, there(?: is|['’]s) an additional combat phase followed by an additional main phase${BOUNDARY}`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [
        makeClause(
          'effect.extra-combat-after-second-main',
          'extraCombatAfterSecondMain',
          {},
          r.value.span,
        ),
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.discover`: "Discover 10." (CR 701.57a: exile cards from the top of your library until you exile a nonland card with mana value N or
 * less; cast it without paying its mana cost or put it into your hand; put the rest on the bottom in a random order). The number is the most
 * the card's mana value may be.
 */
export const EFFECT_DISCOVER = defineRule<Clauses>({
  id: 'effect.discover',
  family: 'effect',
  leading: ['discover'],
  cites: ['CR 701.57 (Discover)', 'CR 701.57a (Discover)'],
  examples: ['discover 10', 'discover 5', 'discover three', 'Discover 4', 'discover X'],
  rejects: ['discover', 'discover 0', 'discover 10 and draw a card', 'discovers 3', 'discover Y'],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('discover '),
      choice(
        map(spanned(satisfy(quantity, (n) => n >= 1)), (n) => number(n.value, n.span)),
        // "Discover X, where X is its toughness" (CR 701.57a, 107.3c): the sentence's "where" says what X is.
        map(spanned(pattern(/X(?![\p{L}\p{N}])/u)), (x): IrAmount => ({ kind: 'x', span: x.span })),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, count] = r.value;
    return {
      ok: true,
      value: [makeClause('effect.discover', 'discover', { count }, { start: pos, end: r.pos })],
      pos: r.pos,
    };
  },
});

/**
 * `effect.discover-treasures`: "If the discovered card's mana value is less than 10, create a number of tapped Treasure tokens equal to the
 * difference." (CR 701.57, 111.10: the number of tokens is how far the card's mana value is under the limit of the Discover before it).
 * It reads the card an instruction of the text before it found; the lowering refuses it after anything else.
 */
export const EFFECT_DISCOVER_TOKENS = defineRule<Clauses>({
  id: 'effect.discover-treasures',
  family: 'effect',
  leading: ['if'],
  cites: [
    'CR 701.57 (Discover)',
    'CR 111.10 (Tokens)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    'if the discovered card’s mana value is less than 10, create a number of tapped Treasure tokens equal to the difference',
    "if the discovered card's mana value is less than 5, create a number of Treasure tokens equal to the difference",
  ],
  rejects: [
    "if the discovered card's mana value is less than 10, create a number of tapped Treasure tokens",
    "if the discovered card's mana value is 10, create a number of tapped Treasure tokens equal to the difference",
    "if the discovered card's mana value is less than 10, create a number of tapped Goblin tokens equal to the difference",
    "if the cast card's mana value is less than 10, create a number of tapped Treasure tokens equal to the difference",
    "if the discovered card's mana value is less than X, create a number of tapped Treasure tokens equal to the difference",
    "if the discovered card's mana value is less than 10, create a number of tapped Treasure tokens equal to the difference and draw a card",
  ],
  parse: (ctx, pos) => {
    const id = 'effect.discover-treasures';
    const r = sequence(
      pattern(/if the discovered card['’]s mana value is less than /iu),
      spanned(satisfy(quantity, (n) => n >= 1)),
      literal(', create a number of '),
      spanned(optional(literal('tapped '), null)),
      pattern(
        new RegExp(`(Treasure|Food|Clue|Blood) tokens equal to the difference${BOUNDARY}`, 'u'),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, limit, , tapped, token] = r.value;
    const name = (token[1] ?? '') as 'Treasure' | 'Food' | 'Clue' | 'Blood';
    const span = { start: pos, end: r.pos };
    const spec: IrToken = {
      kind: 'token',
      predefined: name,
      ...(tapped.value === null ? {} : { tapped: true as const }),
      count: { kind: 'shortfall', limit: limit.value, span: limit.span },
      span,
      rule: id,
    };
    return {
      ok: true,
      value: [makeClause(id, 'createToken', { token: spec }, span)],
      pos: r.pos,
    };
  },
});

/**
 * `effect.exile-until-cast`: "Exile cards from the top of your library until you exile a nonland card. You may cast it without paying its
 * mana cost if that spell's mana value is 8 or less. If you don't, put that card into your hand." (CR 701.57, 608.2g, 401.4: the three
 * sentences are one instruction, kept together by the segmenter). The cards exiled that are not the one found stay in exile.
 */
export const EFFECT_EXILE_UNTIL_CAST = defineRule<Clauses>({
  id: 'effect.exile-until-cast',
  family: 'effect',
  leading: ['exile'],
  cites: [
    'CR 701.57 (Discover)',
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 401.4 (Library)',
  ],
  examples: [
    "exile cards from the top of your library until you exile a nonland card. you may cast it without paying its mana cost if that spell's mana value is 8 or less. if you don't, put that card into your hand",
    'exile cards from the top of your library until you exile a nonland card. you may cast it without paying its mana cost if that spell’s mana value is 3 or less. if you don’t, put that card into your hand',
  ],
  rejects: [
    "exile cards from the top of your library until you exile a nonland card. you may cast it without paying its mana cost if that spell's mana value is 8 or less",
    "exile cards from the top of your library until you exile a creature card. you may cast it without paying its mana cost if that spell's mana value is 8 or less. if you don't, put that card into your hand",
    "exile cards from the top of your library until you exile a nonland card. you may cast it without paying its mana cost if that spell's mana value is 8 or more. if you don't, put that card into your hand",
    "exile cards from the top of your library until you exile a nonland card. you may cast it without paying its mana cost. if you don't, put that card into your hand",
    "exile cards from the top of your library until you exile a nonland card. you may cast it without paying its mana cost if that spell's mana value is X or less. if you don't, put that card into your hand",
    "exile cards from the top of your library until you exile a nonland card. you may cast it without paying its mana cost if that spell's mana value is 8 or less. if you don't, put that card onto the battlefield",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      pattern(/exile cards from the top of your library until you exile a nonland card\. /iu),
      pattern(/you may cast it without paying its mana cost if that spell['’]s mana value is /iu),
      spanned(satisfy(quantity, (n) => n >= 1)),
      pattern(/ or less\. if you don['’]t, put that card into your hand/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, , limit] = r.value;
    return {
      ok: true,
      value: [
        makeClause(
          'effect.exile-until-cast',
          'exileUntilCast',
          { castAtMost: number(limit.value, limit.span) },
          { start: pos, end: r.pos },
        ),
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.exile-until-cast-by-power`: "exile cards from the top of your library until you exile a nonland card. You may cast the exiled card without paying its mana cost if it's a spell with
 * mana value less than or equal to ~'s power. Put the exiled cards not cast this way on the bottom of your library in a random order." (Ryan Sinclair; CR 608.2g, 401.4: one instruction, kept
 * together by the segmenter).
 */
export const EFFECT_EXILE_UNTIL_CAST_BY_POWER = defineRule<Clauses>({
  id: 'effect.exile-until-cast-by-power',
  family: 'effect',
  leading: ['exile'],
  cites: ['CR 608.2g (Resolving Spells and Abilities)', 'CR 401.4 (Library)'],
  examples: [
    "exile cards from the top of your library until you exile a nonland card. you may cast the exiled card without paying its mana cost if it's a spell with mana value less than or equal to ~'s power. put the exiled cards not cast this way on the bottom of your library in a random order",
  ],
  rejects: [
    "exile cards from the top of your library until you exile a nonland card. you may cast the exiled card without paying its mana cost if it's a spell with mana value less than or equal to ~'s power",
    "exile cards from the top of your library until you exile a nonland card. you may cast the exiled card without paying its mana cost if it's a spell with mana value less than ~'s power. put the exiled cards not cast this way on the bottom of your library in a random order",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      pattern(/exile cards from the top of your library until you exile a nonland card\. /iu),
      pattern(
        /you may cast the exiled card without paying its mana cost if it['’]s a spell with mana value less than or equal to ~['’]s power\. /iu,
      ),
      pattern(
        /put the exiled cards not cast this way on the bottom of your library in a random order/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [
        makeClause(
          'effect.exile-until-cast-by-power',
          'exileUntilCastByPower',
          {},
          {
            start: pos,
            end: r.pos,
          },
        ),
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.extra-combats-after-main`: "After this main phase, there are two additional combat phases." (Full Throttle; CR 500.8: each added phase directly follows the main phase
 * going on). One `extraCombat` clause for each phase, added only when the spell resolves in a main phase. Said in the text of a sorcery (`validateCard`).
 */
export const EFFECT_EXTRA_COMBATS_AFTER_MAIN = defineRule<Clauses>({
  id: 'effect.extra-combats-after-main',
  family: 'effect',
  leading: ['after'],
  cites: ['CR 500.8 (General)', 'CR 506.1 (Combat Phase)'],
  examples: [
    'after this main phase, there are two additional combat phases',
    'After this main phase, there are two additional combat phases',
    // Last Night Together: one.
    'after this main phase, there is an additional combat phase',
  ],
  rejects: [
    'after this main phase, there is an additional combat phase followed by an additional main phase',
    'after this main phase, there are three additional combat phases',
    'after this phase, there are two additional combat phases',
    'after this main phase, there are two additional combat phases followed by an additional main phase',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `after this main phase, there (?:are two additional combat phases|is an additional combat phase(?! followed))${BOUNDARY}`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const one = makeClause(
      'effect.extra-combats-after-main',
      'extraCombatAfterMain',
      {},
      r.value.span,
    );
    const single = /there is an/iu.test(ctx.text.slice(pos, r.pos));
    return { ok: true, value: single ? [one] : [one, one], pos: r.pos };
  },
});

/**
 * `effect.only-land-creatures-attack-that-combat`: "Only land creatures can attack during that combat phase." (Bumi, Unleashed; CR 508.1c, 506.1): a restriction of the combat phase
 * the instruction before it added (the lowering folds it into that `extraCombat`).
 */
export const EFFECT_ONLY_LAND_CREATURES_ATTACK = defineRule<Clauses>({
  id: 'effect.only-land-creatures-attack-that-combat',
  family: 'effect',
  leading: ['only'],
  cites: ['CR 508.1c (Declare Attackers Step)', 'CR 506.1 (Combat Phase)'],
  examples: ['Only land creatures can attack during that combat phase'],
  rejects: [
    'only land creatures can attack this turn',
    'only land creatures can block during that combat phase',
    'only land creatures can attack during that combat phase and draw a card',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(`only land creatures can attack during that combat phase${BOUNDARY}`, 'iu'),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [
        makeClause(
          'effect.only-land-creatures-attack-that-combat',
          'onlyLandCreaturesAttackThatCombat',
          {},
          r.value.span,
        ),
      ],
      pos: r.pos,
    };
  },
});

/**
 * `effect.only-chosen-attack-that-combat`: "Only the chosen creatures can attack during that combat phase." (Last Night Together; CR 508.1c, 506.1).
 */
export const EFFECT_ONLY_CHOSEN_ATTACK = defineRule<Clauses>({
  id: 'effect.only-chosen-attack-that-combat',
  family: 'effect',
  leading: ['only'],
  cites: ['CR 508.1c (Declare Attackers Step)', 'CR 506.1 (Combat Phase)'],
  examples: ['Only the chosen creatures can attack during that combat phase'],
  rejects: [
    'only the chosen creatures can attack this turn',
    'only the chosen creatures can block during that combat phase',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `only the chosen creatures can attack during that combat phase${BOUNDARY}`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [
        makeClause(
          'effect.only-chosen-attack-that-combat',
          'onlyChosenAttackThatCombat',
          {},
          r.value.span,
        ),
      ],
      pos: r.pos,
    };
  },
});

const ONE_OF_EACH = '(artifact|creature|enchantment|land|\\p{Lu}\\p{Ll}+)';

/**
 * `effect.exile-one-of-each`: "exile a Human you control and an artifact you control" (Fugitive of the Judoon; CR 608.2c, 701.13): one permanent of each kind, two different ones. A word
 * with a capital is a subtype, another a card type.
 */
export const EFFECT_EXILE_ONE_OF_EACH = defineRule<Clauses>({
  id: 'effect.exile-one-of-each',
  family: 'effect',
  leading: ['exile'],
  cites: ['CR 608.2c (Resolving Spells and Abilities)', 'CR 701.13 (Exile)'],
  examples: ['exile a Human you control and an artifact you control'],
  rejects: [
    'exile a Human you control',
    'exile a Human you control and an artifact',
    'exile a Human an opponent controls and an artifact you control',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `exile an? ${ONE_OF_EACH} you control and an? ${ONE_OF_EACH} you control${BOUNDARY}`,
          'u',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const word = (w: string | undefined): IrArg => ({
      kind: 'name',
      name: w ?? '',
      span: r.value.span,
      rule: 'effect.exile-one-of-each',
    });
    return {
      ok: true,
      value: [
        makeClause(
          'effect.exile-one-of-each',
          'exileOneOfEach',
          { first: word(r.value.value[1]), second: word(r.value.value[2]) },
          r.value.span,
        ),
      ],
      pos: r.pos,
    };
  },
});

export const DRAGON_EFFECT_RULES = [
  EFFECT_EXILE_ONE_OF_EACH,
  EFFECT_ONLY_CHOSEN_ATTACK,
  EFFECT_EXILE_UNTIL_CAST_BY_POWER,
  EFFECT_EXILE_TOP,
  EFFECT_TARGET_EXILES_HALF_LIBRARY,
  EFFECT_MAY_PLAY,
  EFFECT_EXTRA_COMBAT,
  EFFECT_EXTRA_COMBAT_THEN_MAIN,
  EFFECT_EXTRA_COMBAT_FOLLOWED_BY_MAIN,
  EFFECT_EXTRA_COMBAT_AFTER_SECOND_MAIN,
  EFFECT_EXTRA_COMBATS_AFTER_MAIN,
  EFFECT_ONLY_LAND_CREATURES_ATTACK,
  EFFECT_DISCOVER,
  EFFECT_DISCOVER_TOKENS,
  EFFECT_EXILE_UNTIL_CAST,
].map(quietly);
