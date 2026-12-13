/**
 * Effect rules of Expert-Level Safe (Fallout, Science! deck): "exile the top two cards of your library face down" and "You and target opponent each secretly choose 1, 2, or 3. Then those
 * choices are revealed." (CR 101.4, 406.3, 607.2a, 701.13; CR 701.38a read for a choice, as `effect.each-player-chooses-words` reads it). The CR text was not available to check them.
 * The lowerings are `lower/dragons.ts` (`exileTop`) and `lower/player-choices.ts` (`eachPlayerChooses`).
 */
import { choice, fail, literal, map, pattern, satisfy, sequence } from '../../combinators';
import type { IrChoiceArg, IrNoun } from '../../ir/types';
import { quantity } from '../amount/index';
import { defineRule, family, spanned } from '../registry';
import { BOUNDARY, flag, number } from './dragons';
import { type Clauses, makeClause } from './operands';

/**
 * `effect.exile-top-own-face-down`: "exile the top card of your library face down", "exile the top two cards of your library face down" (CR 701.13, 406.3, 607.2a: the controller exiles the
 * top cards of their own library one after the other, face down, so that no player may look at them; the permanent that exiled them remembers them, "exiled with it"). The engine's
 * `exileTop` with `faceDown`, and `linked` in the ability of a permanent (the lowering decides: a spell remembers nothing). Not read: another library, the cards face up, "and look at it"
 * (`effect.exile-top-face-down-look`), one card in the plural, an instruction after it in the same sentence.
 */
export const EFFECT_EXILE_TOP_OWN_FACE_DOWN = defineRule<Clauses>({
  id: 'effect.exile-top-own-face-down',
  family: 'effect',
  leading: ['exile'],
  cites: ['CR 701.13 (Exile)', 'CR 406.3 (Exile)', 'CR 607.2a (Linked Abilities)'],
  examples: [
    'exile the top card of your library face down',
    'exile the top two cards of your library face down',
    'exile the top three cards of your library face down',
  ],
  rejects: [
    'exile the top card of your library',
    'exile the top two cards of your library',
    'exile the top card of your library face down and look at it',
    'exile the top card of your library face down and draw a card',
    'exile the top two cards of your library face down, then draw a card',
    'exile the top one cards of your library face down',
    'exile the top two card of your library face down',
    'exile the top cards of your library face down',
    "exile the top card of target opponent's library face down",
    "exile the top two cards of each opponent's library face down",
    'exile the top card of your graveyard face down',
    'exile top card of your library face down',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.exile-top-own-face-down';
    const head = literal('exile the top ')(ctx, pos);
    if (!head.ok) return head;
    const counted = spanned(
      choice<number>(
        map(pattern(new RegExp(`card${BOUNDARY}`, 'iu')), () => 1),
        map(
          sequence(
            satisfy(quantity, (n) => n >= 2),
            pattern(new RegExp(` cards${BOUNDARY}`, 'iu')),
          ),
          ([n]) => n,
        ),
      ),
    )(ctx, head.pos);
    if (!counted.ok) return counted;
    const tail = pattern(
      new RegExp(` of your library face down${BOUNDARY}(?!,| and\\b| then\\b)`, 'iu'),
    )(ctx, counted.pos);
    if (!tail.ok) return tail;
    const { value, span } = counted.value;
    return {
      ok: true,
      value: [
        makeClause(
          id,
          'exileTop',
          {
            count: number(value, span),
            faceDown: flag(id, true, span),
            linkedIfPermanent: flag(id, true, span),
          },
          { start: pos, end: tail.pos },
        ),
      ],
      pos: tail.pos,
    };
  },
});

/** "1, 2, or 3": two to eight numbers, each of one to two digits. */
const NUMBER_LIST = /(\d{1,2}(?:, \d{1,2})*),? or (\d{1,2})(?![\p{L}\p{N}])/u;

/**
 * `effect.players-secretly-choose-numbers`: "you and target opponent each secretly choose 1, 2, or 3. Then those choices are revealed" (CR 101.4, 608.2d, 701.38a read for a choice: each
 * player named chooses one of the numbers without being told what the other chose, and the choices are shown together; the numbers have no rules meaning of their own, each is
 * connected to an instruction the rest of the text gives). The two sentences are kept together by the segmenter. The engine's `eachPlayerChooses` with `secret`, of you and a target
 * opponent. Not read: "target player" (the other player could be you), "each opponent" (`effect.each-player-chooses-words`), one number, a repeated number, no reveal, a reveal that is
 * not the sentence after it, an instruction after it in the same sentence.
 */
export const EFFECT_PLAYERS_SECRETLY_CHOOSE_NUMBERS = defineRule<Clauses>({
  id: 'effect.players-secretly-choose-numbers',
  family: 'effect',
  leading: ['you'],
  cites: [
    'CR 101.4 (Handling Simultaneous Decisions)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 701.38a (Vote)',
  ],
  examples: [
    'you and target opponent each secretly choose 1, 2, or 3. Then those choices are revealed',
    'You and target opponent each secretly choose 1, 2, 3, or 4. Then those choices are revealed',
    'you and target opponent each secretly choose 1 or 2. Then those choices are revealed',
  ],
  rejects: [
    'you and target opponent each secretly choose 1, 2, or 3',
    'you and target opponent each secretly choose 1, 2, or 3. Then those choices are revealed and',
    'you and target opponent each secretly choose 1, 2, or 3. Then those choices are revealed.',
    'you and target opponent each secretly choose 1, 2, or 3, then those choices are revealed',
    'you and target opponent each secretly choose 1, 2, or 3. Then those votes are revealed',
    'you and target player each secretly choose 1, 2, or 3. Then those choices are revealed',
    'you and target opponent each choose 1, 2, or 3. Then those choices are revealed',
    'you and target opponent each secretly choose 1. Then those choices are revealed',
    'you and target opponent each secretly choose 1, 1, or 3. Then those choices are revealed',
    'you and target opponent each secretly choose 1, 2, or 3. Then those choices are revealed and draw a card',
    'each opponent secretly chooses 1, 2, or 3. Then those choices are revealed',
    'you and each opponent each secretly choose 1, 2, or 3. Then those choices are revealed',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.players-secretly-choose-numbers';
    const who = family<IrNoun>('noun', { only: ['noun.you-and-player'] })(ctx, pos);
    if (!who.ok) return who;
    // "Target opponent", not "target player": the other player may not be you.
    if (who.value.members?.[1]?.filter.player !== 'opponent') return fail(ctx, pos);
    const r = sequence(
      literal(' secretly choose '),
      spanned(pattern(NUMBER_LIST)),
      pattern(
        new RegExp(`\\. then those choices are revealed${BOUNDARY}(?!,| and\\b| then\\b)`, 'iu'),
      ),
    )(ctx, who.pos);
    if (!r.ok) return r;
    const text = r.value[1].value[0];
    const options = text.split(/,? or |, /u);
    if (new Set(options).size !== options.length || options.length > 8) return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    const optionsArg: IrChoiceArg = {
      kind: 'choiceKind',
      what: 'option',
      options,
      span: r.value[1].span,
      rule: id,
    };
    return {
      ok: true,
      value: [
        makeClause(
          id,
          'eachPlayerChooses',
          {
            options: optionsArg,
            who: who.value,
            secret: flag(id, true, span),
          },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

export const SECRET_NUMBERS_EFFECT_RULES = [
  EFFECT_EXILE_TOP_OWN_FACE_DOWN,
  EFFECT_PLAYERS_SECRETLY_CHOOSE_NUMBERS,
];
