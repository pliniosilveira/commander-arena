/**
 * Effect rule of Torment of Hailfire: "Repeat the following process X times. Each opponent loses 3 life unless that player sacrifices a nonland permanent of their choice or discards a
 * card." (CR 608.2c, 118.12a, 701.21a, 701.9).
 */
import { literal, optional, pattern, satisfy, sequence } from '../../combinators';
import type { IrAmount, IrNoun } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, single } from './operands';

const RULE = 'effect.repeat-each-opponent-unless';

/**
 * `effect.repeat-each-opponent-unless` (CR 608.2c, 118.12a, 701.21a, 701.9, 101.4): the two sentences (kept together by `splitSentences`) as one instruction: X times, each opponent in
 * turn order loses the life unless they sacrifice a permanent of the kind of their choice or discard a card (the rulings: they may always choose to lose the life). The engine's `repeat`
 * of a `forEachPlayer` of the opponents, each acting for themselves, of an `unlessPays` with the sacrifice as `cost` and the discard as the other cost. Not read: another number of
 * repetitions than X, another payer, another loss than life, another cost or only one of the two, more words after it.
 */
export const EFFECT_REPEAT_EACH_OPPONENT_UNLESS = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['repeat'],
  cites: [
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 118.12a (Costs)',
    'CR 701.21a (Sacrifice)',
    'CR 701.9a (Discard)',
  ],
  examples: [
    'repeat the following process X times. Each opponent loses 3 life unless that player sacrifices a nonland permanent of their choice or discards a card',
    'Repeat the following process X times. Each opponent loses 2 life unless that player sacrifices a creature or discards a card',
  ],
  rejects: [
    'repeat the following process X times. Each opponent loses 3 life unless that player sacrifices a nonland permanent of their choice',
    'repeat the following process three times. Each opponent loses 3 life unless that player sacrifices a nonland permanent of their choice or discards a card',
    'repeat the following process X times. Each player loses 3 life unless that player sacrifices a nonland permanent of their choice or discards a card',
    'repeat the following process X times. Each opponent loses 3 life unless that player sacrifices a nonland permanent of their choice or discards two cards and draws a card',
    'repeat the following process X times. Each opponent loses 3 life unless that player sacrifices a nonland permanent of your choice or discards a card',
  ],
  parse: single(
    RULE,
    (ctx, pos) => {
      const r = sequence(
        spanned(pattern(/repeat the following process x times\. /iu)),
        literal('each opponent loses '),
        satisfy(
          family<IrAmount>('amount', { only: ['amount.number'] }),
          (a) => a.kind === 'number' && a.value >= 1,
        ),
        literal(' life unless that player sacrifices '),
        satisfy(
          family<IrNoun>('noun', { only: ['noun.a-permanent'] }),
          (what) =>
            what.det === 'a' && what.count === undefined && !what.other && what.anyNumber !== true,
        ),
        optional(literal(' of their choice'), null),
        literal(' or discards '),
        satisfy(
          family<IrAmount>('amount', { only: ['amount.number', 'amount.article'] }),
          (a) => a.kind === 'number' && a.value >= 1,
        ),
        pattern(new RegExp(` cards?${BOUNDARY}(?! and| then|,)`, 'iu')),
      )(ctx, pos);
      if (!r.ok) return r;
      const [times, , life, , what, , , discard] = r.value;
      const x: IrAmount = { kind: 'x', span: times.span };
      return { ok: true, value: { times: x, life, what, discard }, pos: r.pos };
    },
    ({
      times,
      life,
      what,
      discard,
    }: {
      times: IrAmount;
      life: IrAmount;
      what: IrNoun;
      discard: IrAmount;
    }) => ({
      verb: 'repeatEachOpponentUnless',
      args: { times, life, what, discard },
    }),
  ),
});

export const REPEAT_UNLESS_EFFECT_RULES = [EFFECT_REPEAT_EACH_OPPONENT_UNLESS];
