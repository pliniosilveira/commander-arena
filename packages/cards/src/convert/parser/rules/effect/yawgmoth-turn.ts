/**
 * Effect rules of "Until end of turn, you may play lands and cast spells from your graveyard. If a card would be put into your graveyard from anywhere this turn, exile that card
 * instead." (Magus of the Will). The lowerings are `lower/yawgmoth-turn.ts`.
 */
import { fail, pattern } from '../../combinators';
import { defineRule } from '../registry';
import { type Clauses, makeClause } from './operands';

const PLAY_ID = 'effect.play-and-cast-from-graveyard';
const EXILE_ID = 'effect.exile-your-cards-instead-this-turn';

/**
 * `effect.play-and-cast-from-graveyard`: "Until end of turn, you may play lands and cast spells from your graveyard" (CR 305.1, 601.2, 611.2a): the engine's `mayCastSpells`
 * over every card of the graveyard, with `lands`; the duration and "you may" are part of the sentence. Not read: a kind of card, another graveyard, another duration.
 */
export const EFFECT_PLAY_AND_CAST_FROM_GRAVEYARD = defineRule<Clauses>({
  id: PLAY_ID,
  family: 'effect',
  leading: ['until'],
  cites: ['CR 305.1 (Lands)', 'CR 601.2 (Casting Spells)', 'CR 611.2a (Continuous Effects)'],
  examples: ['Until end of turn, you may play lands and cast spells from your graveyard'],
  rejects: [
    'Until end of turn, you may play lands from your graveyard',
    'Until end of turn, you may cast spells from your graveyard',
    'Until end of turn, you may play lands and cast spells from a graveyard',
    "Until end of turn, you may play lands and cast spells from your opponent's graveyard",
    'Until end of turn, you may play lands and cast creature spells from your graveyard',
    'Until end of turn, you may play lands and cast spells from your graveyard or exile',
    'Until your next turn, you may play lands and cast spells from your graveyard',
    'You may play lands and cast spells from your graveyard',
    'Until end of turn, you may play lands and cast spells from your graveyard and draw a card',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /until end of turn, you may play lands and cast spells from your graveyard(?![\p{L}\p{N}'’])(?!\s+(?:or|and)\b)/iu,
    )(ctx, pos);
    if (!r.ok) return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [makeClause(PLAY_ID, 'playAndCastFromGraveyard', {}, span)],
      pos: r.pos,
    };
  },
});

/**
 * `effect.exile-your-cards-instead-this-turn`: "If a card would be put into your graveyard from anywhere this turn, exile that card instead" (CR 614.1a, 611.2a): a
 * replacement effect for the rest of the turn; the engine's `exileYourCardsInsteadOfGraveyardThisTurn`. Not read: a kind of card, a permanent, another graveyard or duration.
 */
export const EFFECT_EXILE_YOUR_CARDS_INSTEAD_THIS_TURN = defineRule<Clauses>({
  id: EXILE_ID,
  family: 'effect',
  leading: ['if'],
  cites: ['CR 614.1a (Replacement Effects)', 'CR 611.2a (Continuous Effects)'],
  examples: [
    'If a card would be put into your graveyard from anywhere this turn, exile that card instead',
  ],
  rejects: [
    'If a card would be put into your graveyard from anywhere, exile it instead',
    'If a card or token would be put into your graveyard from anywhere this turn, exile it instead',
    'If a card would be put into a graveyard from anywhere this turn, exile that card instead',
    "If a card would be put into an opponent's graveyard from anywhere this turn, exile that card instead",
    'If a creature card would be put into your graveyard from anywhere this turn, exile that card instead',
    'If a card would be put into your graveyard from anywhere this turn, exile that card instead and draw a card',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /if a card would be put into your graveyard from anywhere this turn, exile (?:that card|it) instead(?![\p{L}\p{N}'’])(?!\s+and\b|,)/iu,
    )(ctx, pos);
    if (!r.ok) return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [makeClause(EXILE_ID, 'exileYourCardsThisTurn', {}, span)],
      pos: r.pos,
    };
  },
});

const CAST_ID = 'effect.cast-spells-from-graveyard-this-turn';

/**
 * `effect.cast-spells-from-graveyard-this-turn`: "you may cast spells from your graveyard this turn" (Forgotten Cellar; CR 601.2, 611.2a): the engine's `mayCastSpells` over every
 * card of the graveyard. Not read: a kind of spell (the rules that name one read it), lands, another graveyard or duration.
 */
export const EFFECT_CAST_SPELLS_FROM_GRAVEYARD_THIS_TURN = defineRule<Clauses>({
  id: CAST_ID,
  family: 'effect',
  leading: ['cast'],
  cites: ['CR 601.2 (Casting Spells)', 'CR 611.2a (Continuous Effects)'],
  // "You may" is read by the sentence, which leaves the instruction after it.
  examples: ['cast spells from your graveyard this turn'],
  rejects: [
    'cast spells from your graveyard',
    'cast spells from a graveyard this turn',
    'cast spells from your graveyard this turn or next turn',
    'cast creature spells from your graveyard this turn',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/cast spells from your graveyard this turn(?![\p{L}\p{N}'’])(?!\s+or\b)/iu)(
      ctx,
      pos,
    );
    if (!r.ok) return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [makeClause(CAST_ID, 'castSpellsFromGraveyardThisTurn', {}, span)],
      pos: r.pos,
    };
  },
});

const ANY_ID = 'effect.cast-from-any-graveyard-and-exile';

/**
 * `effect.cast-from-any-graveyard-and-exile`: "Until end of turn, you may cast instant and sorcery spells from any graveyard. If a spell cast this way would be put into a graveyard,
 * exile it instead" (The Great Work; CR 601.2, 611.2a, 614.1a): the engine's `mayCastSpells` with `anyGraveyard` and `exileInstead`. The two sentences are one permission. Not read:
 * another kind of spell, one graveyard, another duration, no rider.
 */
export const EFFECT_CAST_FROM_ANY_GRAVEYARD_AND_EXILE = defineRule<Clauses>({
  id: ANY_ID,
  family: 'effect',
  leading: ['until'],
  cites: [
    'CR 601.2 (Casting Spells)',
    'CR 611.2a (Continuous Effects)',
    'CR 614.1a (Replacement Effects)',
  ],
  examples: [
    'Until end of turn, you may cast instant and sorcery spells from any graveyard. If a spell cast this way would be put into a graveyard, exile it instead',
  ],
  rejects: [
    'Until end of turn, you may cast instant and sorcery spells from any graveyard',
    'Until end of turn, you may cast instant and sorcery spells from your graveyard. If a spell cast this way would be put into a graveyard, exile it instead',
    'Until end of turn, you may cast creature spells from any graveyard. If a spell cast this way would be put into a graveyard, exile it instead',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /until end of turn, you may cast instant and sorcery spells from any graveyard\. If a spell cast this way would be put into a graveyard, exile it instead(?![\p{L}\p{N}'’])(?!\s+and\b|,)/iu,
    )(ctx, pos);
    if (!r.ok) return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [makeClause(ANY_ID, 'castFromAnyGraveyardAndExile', {}, span)],
      pos: r.pos,
    };
  },
});

export const YAWGMOTH_TURN_RULES = [
  EFFECT_CAST_FROM_ANY_GRAVEYARD_AND_EXILE,
  EFFECT_CAST_SPELLS_FROM_GRAVEYARD_THIS_TURN,
  EFFECT_PLAY_AND_CAST_FROM_GRAVEYARD,
  EFFECT_EXILE_YOUR_CARDS_INSTEAD_THIS_TURN,
];
