/**
 * Effect rule of Cosmic Intervention: the replacement a spell makes for the rest of the turn, with the return of what it exiled (CR 614.1a, 603.7). The lowering is
 * `lower/exile-instead-this-turn.ts`; the segmenter keeps the two sentences together (`segment-exile-instead-return.ts`).
 */
import { fail, literal, map, pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { permanentPhrase, withoutZone } from '../noun/phrases';
import { defineRule, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.exile-instead-this-turn-return';

/**
 * `effect.exile-instead-this-turn-return`: "If a permanent you control would be put into a graveyard from the battlefield this turn, exile it instead. Return it to the battlefield
 * under its owner's control at the beginning of the next end step." (Cosmic Intervention; CR 614.1a, 614.6, 700.4, 603.7, 603.7c, 111.8): for the rest of the turn each permanent of the
 * kind the controller of the spell controls that would die is exiled instead, and a delayed triggered ability of its own returns each card to the battlefield under its owner's control
 * at the beginning of the next end step (a token ceases to exist in exile). The engine's `exileInsteadOfGraveyardThisTurn` with `returnAtNextEndStep`. Not read: a kind of permanent another player controls ("you control" is the controller of the spell), another duration, "instead" without the return, the
 * return without "owner's control", another step, a trailing instruction.
 */
export const EFFECT_EXILE_INSTEAD_THIS_TURN_RETURN = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['if'],
  cites: [
    'CR 614.1a (Replacement Effects)',
    'CR 614.6 (Replacement Effects)',
    'CR 700.4 (General)',
    'CR 603.7 (Delayed Triggered Abilities)',
    'CR 111.8 (Tokens)',
  ],
  examples: [
    "If a permanent you control would be put into a graveyard from the battlefield this turn, exile it instead. Return it to the battlefield under its owner's control at the beginning of the next end step",
    "If a creature you control would be put into a graveyard from the battlefield this turn, exile it instead. Return it to the battlefield under its owner's control at the beginning of the next end step",
  ],
  rejects: [
    'If a permanent you control would be put into a graveyard from the battlefield this turn, exile it instead',
    "If a permanent you control would be put into a graveyard from the battlefield, exile it instead. Return it to the battlefield under its owner's control at the beginning of the next end step",
    "If a permanent an opponent controls would be put into a graveyard from the battlefield this turn, exile it instead. Return it to the battlefield under its owner's control at the beginning of the next end step",
    "If a permanent would be put into a graveyard from the battlefield this turn, exile it instead. Return it to the battlefield under its owner's control at the beginning of the next end step",
    'If a permanent you control would be put into a graveyard from the battlefield this turn, exile it instead. Return it to the battlefield under its owner’s control at the beginning of the next combat',
    'If a permanent you control would be put into a graveyard from the battlefield this turn, exile it instead. Return it to the battlefield under your control at the beginning of the next end step',
    "If a permanent you control would be put into a graveyard from the battlefield this turn, exile it instead. Return it to the battlefield under its owner's control at the beginning of the next end step and draw a card.",
  ],
  parse: (ctx, pos) => {
    const head = sequence(
      // One token, so a sentence that only starts with "if" stops where it starts (the diagnostics point at the sentence, not past its first word).
      pattern(/if an? /i),
      spanned(map(permanentPhrase(false, 'all'), withoutZone)),
      literal(' would be put into a graveyard from the battlefield this turn, exile it instead. '),
    )(ctx, pos);
    if (!head.ok) return head;
    const { value: filter, span: nounSpan } = head.value[1];
    // "A permanent you control": the controller of the spell, no other player's permanents.
    if (filter.controller !== 'you' || filter.anyOf !== undefined) return fail(ctx, pos);
    const tail = pattern(
      /return it to the battlefield under its owner['’]s control at the beginning of the next end step(?![\p{L}\p{N}])(?!\s+and\b|,)/iu,
    )(ctx, head.pos);
    if (!tail.ok) return fail(ctx, pos);
    const span = { start: pos, end: tail.pos };
    const objects: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter,
      upTo: false,
      plural: false,
      other: false,
      span: nounSpan,
      rule: ID,
    };
    return {
      ok: true,
      value: [makeClause(ID, 'exileInsteadThisTurnReturn', { objects }, span)],
      pos: tail.pos,
    };
  },
});

export const EXILE_INSTEAD_THIS_TURN_RULES = [EFFECT_EXILE_INSTEAD_THIS_TURN_RETURN];
