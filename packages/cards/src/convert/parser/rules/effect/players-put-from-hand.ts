/**
 * Effect rule of Kynaios and Tiro of Meletis (issue 140, deck 20 Ways to Win): "Each player may put a land card from their hand onto the battlefield, then each opponent who didn't draws a
 * card." The lowering is in `lower/players-put-from-hand.ts`.
 */
import { fail, pattern } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, quietly } from '../registry';
import { type Clauses, makeClause } from './operands';

const RULE = 'effect.each-player-may-put-from-hand-then-didnt-draw';

/** Only the end of the sentence may follow: nothing that adds an instruction the rule would not run. */
const MORE_AFTER = /^(?:,| and\b| then\b)/iu;

/**
 * `effect.each-player-may-put-from-hand-then-didnt-draw`: "each player may put a land card from their hand onto the battlefield, then each opponent who didn't draws a card" (Kynaios and
 * Tiro of Meletis; CR 101.4, 608.2d, 603.6a, 110.2a, 121.1): each player, in turn order, may choose a card of that kind in their own hand, without revealing it; once all have chosen the
 * cards enter together, each under its owner's control; each opponent who put none (chose none or had none) draws a card. The engine's `eachPlayerMayPutFromHand` of `eachPlayer` and a
 * `draw` of `actedThisWay` `put` with `didnt`. Not read: "each opponent" or "you" for the first group, another number of cards, "tapped", a card of two kinds, more after the draw.
 */
export const EFFECT_EACH_PLAYER_MAY_PUT_FROM_HAND_THEN_DIDNT_DRAW = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 101.4 (Golden Rules)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 603.6a (Enters-the-Battlefield Abilities)',
    'CR 121.1 (Drawing a Card)',
  ],
  examples: [
    "each player may put a land card from their hand onto the battlefield, then each opponent who didn't draws a card",
    'Each player may put a creature card from their hand onto the battlefield, then each opponent who didn’t draws a card',
  ],
  rejects: [
    'each player may put a land card from their hand onto the battlefield',
    "each opponent may put a land card from their hand onto the battlefield, then each opponent who didn't draws a card",
    "each player may put a land card from their hand onto the battlefield, then each player who didn't draws a card",
    "each player may put a land card from their hand onto the battlefield, then each opponent who didn't draws two cards",
    "each player may put a land card from their hand onto the battlefield tapped, then each opponent who didn't draws a card",
    "each player may put an instant card from their hand onto the battlefield, then each opponent who didn't draws a card",
    "each player may put a land card from their hand onto the battlefield, then each opponent who didn't draws a card and gains 1 life",
    "each player may put a land card from your hand onto the battlefield, then each opponent who didn't draws a card",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      new RegExp(
        `each player may put an? (land|creature|artifact|enchantment) card from their hand onto the battlefield, then each opponent who didn['’]t draws a card${BOUNDARY}`,
        'iu',
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    if (MORE_AFTER.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    const type = (r.value[1] ?? '').toLowerCase();
    const card: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: { zone: 'hand', types: [type], controller: 'you', card: true, raw: `${type} card` },
      upTo: false,
      plural: false,
      other: false,
      span,
      rule: RULE,
    };
    return {
      ok: true,
      value: [makeClause(RULE, 'eachPlayerMayPutFromHandThenDidntDraw', { card }, span)],
      pos: r.pos,
    };
  },
});

/** Quiet: a line this rule does not read ("Each player may draw a card") must stop where it always did. */
export const PLAYERS_PUT_FROM_HAND_EFFECT_RULES = [
  quietly(EFFECT_EACH_PLAYER_MAY_PUT_FROM_HAND_THEN_DIDNT_DRAW),
];
