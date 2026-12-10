/**
 * Conditions of the die roll and of a card in a graveyard (D-271): "the result is 1" (CR 706.2, 706.3a: the number on the die, read by the
 * instructions after the roll) and "~ is in your graveyard" (CR 113.6b, 603.4: the intervening "if" of an ability that works from the graveyard).
 */
import { fail, pattern } from '../../combinators';
import type { IrComparison, IrCondition } from '../../ir/types';
import { defineRule, spanned } from '../registry';

/**
 * `condition.die-result`: "the result is 1", "the result is 4 or more", "the result is 2 or less" (CR 706.2, 706.3a: "If the result was in this range,
 * [effect]"). The number is written in digits and is at least 1; "or higher" and "or greater" are "or more", "or lower" is "or less". A range of two
 * numbers ("1-3"), a list ("1 or 2"), a number word, a modifier and "the result of the roll is" are not read. Where it may stand (after the roll
 * of the same text, with a number the die can show) is checked by the lowering, which knows the roll.
 */
export const CONDITION_DIE_RESULT = defineRule<IrCondition>({
  id: 'condition.die-result',
  family: 'condition',
  leading: ['the'],
  cites: ['CR 706.2 (Rolling a Die)', 'CR 706.3a (Rolling a Die)', 'CR 706.3b (Rolling a Die)'],
  examples: [
    'the result is 1',
    'the result is 4 or more',
    'the result is 4 or higher',
    'the result is 4 or greater',
    'the result is 2 or less',
    'the result is 2 or lower',
    'the result is 20',
  ],
  rejects: [
    'the result is',
    'the result is 0',
    'the result is 1-3',
    'the result is 1–3',
    'the result is 1 or 2',
    'the result is 1 or fewer',
    'the result is one',
    'the result is at least 4',
    'the result is greater than 4',
    'the result is 4 or more,',
    'the results are 1',
    'the result was 1',
    'the roll is 1',
    'that result is 1',
    'the result is X',
    'the result is 1 or more or less',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /the result is (\d+)(?: or (more|higher|greater|less|lower))?(?![\p{L}\p{N}])(?![-–—])(?! or )(?! to \d)/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const { value: match, span } = r.value;
    const value = Number(match[1]);
    if (!Number.isSafeInteger(value) || value < 1) return fail(ctx, pos);
    const word = (match[2] ?? '').toLowerCase();
    const compare: IrComparison = {
      cmp: word === '' ? 'equal' : word === 'less' || word === 'lower' ? 'atMost' : 'atLeast',
      value,
    };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'dieResult', compare },
        span,
        rule: 'condition.die-result',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.this-in-your-graveyard`: "~ is in your graveyard", "this card is in your graveyard" (CR 113.6b, 603.4, 400.7): the card the text belongs to
 * is in its owner's graveyard, read from the card itself as the event happens and again as the ability resolves. The engine's `thisInYourGraveyard`,
 * which the lowering of a triggered ability accepts as its intervening "if" when the ability works from the graveyard (it returns the card). Not read:
 * another zone ("in your hand", "on the battlefield"), another graveyard ("in a graveyard", "in an opponent's graveyard"), another card ("target card"),
 * a negation, or more words after it. Skyclave Shade: "this card is in your graveyard and it's your turn" adds the test of the engine's `yourTurn` (both must hold).
 */
export const CONDITION_THIS_IN_YOUR_GRAVEYARD = defineRule<IrCondition>({
  id: 'condition.this-in-your-graveyard',
  family: 'condition',
  leading: ['~', 'this'],
  cites: ['CR 113.6b (Abilities)', 'CR 603.4 (Handling Triggered Abilities)', 'CR 400.7 (General)'],
  examples: [
    '~ is in your graveyard',
    'this card is in your graveyard',
    "this card is in your graveyard and it's your turn",
  ],
  rejects: [
    "this card is in your graveyard and it's not your turn",
    "this card is in your graveyard and it's your turn and you control a Mountain",
    "this card is in your graveyard or it's your turn",
    '~ is in a graveyard',
    "~ is in an opponent's graveyard",
    '~ is in your hand',
    '~ is on the battlefield',
    '~ is not in your graveyard',
    '~ isn’t in your graveyard',
    '~ is in your graveyards',
    '~ was in your graveyard',
    '~ is in your graveyard or exile',
    '~ is in your graveyard and you control a Mountain',
    'this creature is in your graveyard',
    'this card is in the graveyard',
    'that card is in your graveyard',
    'it is in your graveyard',
    "it's in your graveyard",
  ],
  parse: (ctx, pos) => {
    const turn = spanned(
      pattern(
        /(?:~|this card) is in your graveyard and it['’]s your turn(?![\p{L}\p{N}])(?! and )(?! or )/iu,
      ),
    )(ctx, pos);
    if (turn.ok) {
      const span = turn.value.span;
      return {
        ok: true,
        value: {
          kind: 'condition',
          test: {
            kind: 'and',
            terms: [
              {
                kind: 'condition',
                test: { kind: 'thisInYourGraveyard' },
                span,
                rule: 'condition.this-in-your-graveyard',
              },
              {
                kind: 'condition',
                test: { kind: 'yourTurn' },
                span,
                rule: 'condition.this-in-your-graveyard',
              },
            ],
          },
          span,
          rule: 'condition.this-in-your-graveyard',
        },
        pos: turn.pos,
      };
    }
    const r = spanned(
      pattern(/(?:~|this card) is in your graveyard(?![\p{L}\p{N}])(?! or )(?! and )/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'thisInYourGraveyard' },
        span: r.value.span,
        rule: 'condition.this-in-your-graveyard',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.you-win-clash`: "you win" (CR 701.30d: a player wins a clash if they revealed a card with a higher mana value than all other cards revealed in that clash), the test of the sentence
 * after "clash with an opponent". Where it may stand (after the clash of the same text) is checked by the lowering, which knows the clash. Not read: "you win the game" (an effect),
 * "you lose", "you won", "an opponent wins" and more words after it.
 */
export const CONDITION_YOU_WIN_CLASH = defineRule<IrCondition>({
  id: 'condition.you-win-clash',
  family: 'condition',
  leading: ['you'],
  cites: ['CR 701.30d (Clash)'],
  examples: ['you win'],
  rejects: [
    'you win the game',
    'you won',
    'you lose',
    'you wins',
    'an opponent wins',
    'you win a coin flip',
    'you win the flip',
    'you win all the flips',
    'you win two or more flips',
    'you win or lose',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /you win(?![\p{L}\p{N}])(?! the game)(?! the flip)(?! all the flips)(?! (?:one|two|three|four|five|six|seven|eight|nine|ten) or more flips)(?! or )/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'clashWon' },
        span: r.value.span,
        rule: 'condition.you-win-clash',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.die-result-range`: "the result is 10 to 19" (CR 706.2, 706.3a: a row of a results table names the results it covers, a range of two numbers): the result of the latest roll of
 * this resolution is at least the first and at most the second. The engine's `and` of two `dieResult` comparisons. Not read: a range that runs backwards or has one end, "or", a third number.
 */
export const CONDITION_DIE_RESULT_RANGE = defineRule<IrCondition>({
  id: 'condition.die-result-range',
  family: 'condition',
  leading: ['the'],
  cites: ['CR 706.2 (Rolling a Die)', 'CR 706.3a (Rolling a Die)'],
  examples: ['the result is 10 to 19', 'the result is 1 to 9'],
  rejects: [
    'the result is 19 to 10',
    'the result is 10 to',
    'the result is 10 to 19 to 20',
    'the result is 0 to 9',
    'the result is 10 or 19',
    'the result is 10–19',
    'the result is X to 19',
    'the result is 5 to 5',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(/the result is (\d+) to (\d+)(?![\p{L}\p{N}])(?! to )/iu))(ctx, pos);
    if (!r.ok) return r;
    const { value: match, span } = r.value;
    const low = Number(match[1]);
    const high = Number(match[2]);
    if (!Number.isSafeInteger(low) || !Number.isSafeInteger(high) || low < 1 || high <= low) {
      return fail(ctx, pos);
    }
    const term = (compare: IrComparison): IrCondition => ({
      kind: 'condition',
      test: { kind: 'dieResult', compare },
      span,
      rule: 'condition.die-result-range',
    });
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: {
          kind: 'and',
          terms: [term({ cmp: 'atLeast', value: low }), term({ cmp: 'atMost', value: high })],
        },
        span,
        rule: 'condition.die-result-range',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.you-win-the-flip`: "you win the flip" and "you lose the flip" (CR 705.2: a player who flips a coin after calling it wins when the call matches the result, loses otherwise), the test
 * of the sentence after "flip a coin". Where it may stand (after the flip of the same text) is checked by the lowering, which knows the flip. Not read: "you win a coin flip" (a trigger),
 * "you win the game", "you won the flip", "an opponent wins the flip" and more words after it.
 */
export const CONDITION_YOU_WIN_THE_FLIP = defineRule<IrCondition>({
  id: 'condition.you-win-the-flip',
  family: 'condition',
  leading: ['you', 'they'],
  cites: ['CR 705.2 (Flipping a Coin)'],
  examples: ['you win the flip', 'you lose the flip', 'they win the flip', 'they lose the flip'],
  rejects: [
    'you win a coin flip',
    'you win the game',
    'you won the flip',
    'an opponent wins the flip',
    'you win the flips',
    'you win the flip and',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(/(?:you|they) (win|lose) the flip(?![\p{L}\p{N}])(?! and\b)/iu))(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    const lost = /lose/iu.test(ctx.text.slice(pos, r.pos));
    const they = /^they/iu.test(ctx.text.slice(pos, r.pos));
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: {
          kind: lost ? 'coinFlipLost' : 'coinFlipWon',
          ...(they ? { they: true as const } : {}),
        },
        span: r.value.span,
        rule: 'condition.you-win-the-flip',
      },
      pos: r.pos,
    };
  },
});

/**
 * `condition.die-result-above-damage`: "the result is greater than the damage dealt", "the result is greater than the damage dealt or the result is 12" (Sword of Hours, CR 706.2, 706.3b):
 * the result of the latest roll of this resolution is more than the damage of the event that caused the trigger, or (with the second part) is that number. The engine's `dieResultAbove`
 * (and an `or` with `dieResult`). Where it may stand (after the roll of the same text, in a trigger about damage) is checked by the lowering and `validateCard`. Not read: another
 * amount, "at least", a different last number, a number of 0.
 */
export const CONDITION_DIE_RESULT_ABOVE_DAMAGE = defineRule<IrCondition>({
  id: 'condition.die-result-above-damage',
  family: 'condition',
  leading: ['the'],
  cites: ['CR 706.2 (Rolling a Die)', 'CR 706.3b (Rolling a Die)'],
  examples: [
    'the result is greater than the damage dealt',
    'the result is greater than the damage dealt or the result is 12',
    'the result is greater than the damage dealt or the result is 20',
  ],
  rejects: [
    'the result is greater than',
    'the result is greater than the damage',
    'the result is greater than the damage dealt or',
    'the result is greater than the damage dealt or the result is',
    'the result is greater than the damage dealt or the result is 0',
    'the result is greater than the damage dealt or the result is 12 or more',
    'the result is less than the damage dealt',
    'the result is at least the damage dealt',
    'the result is greater than the damage dealt this turn',
    'the results are greater than the damage dealt',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /the result is greater than the damage dealt(?![\p{L}\p{N}])(?: or the result is (\d+)(?![\p{L}\p{N}])(?! or ))?(?! this turn)/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const { value: match, span } = r.value;
    const above: IrCondition = {
      kind: 'condition',
      test: { kind: 'dieResultAbove', than: { kind: 'triggerDamage', span } },
      span,
      rule: 'condition.die-result-above-damage',
    };
    if (match[1] === undefined) return { ok: true, value: above, pos: r.pos };
    const value = Number(match[1]);
    if (!Number.isSafeInteger(value) || value < 1) return fail(ctx, pos);
    const exactly: IrCondition = {
      kind: 'condition',
      test: { kind: 'dieResult', compare: { cmp: 'equal', value } },
      span,
      rule: 'condition.die-result-above-damage',
    };
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: { kind: 'or', terms: [above, exactly] },
        span,
        rule: 'condition.die-result-above-damage',
      },
      pos: r.pos,
    };
  },
});

export const ARDEN_CONDITION_RULES = [
  CONDITION_DIE_RESULT,
  CONDITION_THIS_IN_YOUR_GRAVEYARD,
  CONDITION_YOU_WIN_CLASH,
  CONDITION_YOU_WIN_THE_FLIP,
  CONDITION_DIE_RESULT_RANGE,
  CONDITION_DIE_RESULT_ABOVE_DAMAGE,
];
