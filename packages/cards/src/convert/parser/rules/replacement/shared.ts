import {
  choice,
  fail,
  literal,
  map,
  optional,
  type Parser,
  pattern,
  quiet,
  sequence,
} from '../../combinators';
import type { IrAbility, IrAmount, IrClause, IrCounterSpec, Span } from '../../ir/types';
import { countAmount } from '../amount/count';
import { HISTORY_VALUE } from '../amount/history';
import { positiveCount } from '../amount/index';
import { family, spanned } from '../registry';

/** "~ enters" and the pre-2024 "~ enters the battlefield" (the longer one first). */
export const ENTERS = choice(literal('~ enters the battlefield'), literal('~ enters'));

/** A replacement ability whose event is `event`. */
export function replacement(rule: string, span: Span, event: IrClause): IrAbility {
  return { kind: 'replacement', event, span, rule };
}

/**
 * " with two +1/+1 counters on it.": the tail of "~ enters with N counters on it." (CR 122.6,
 * 614.1c). The count is a number, a number word or "a"/"an"; the counter is "+1/+1", "-1/-1" or a
 * named kind ("charge"). `rule` is the id of the rule reading it. With `allowX` the count may be "X"
 * (stage P16, D-103: the X of the spell that became the permanent, CR 107.3m). With `allowEach` the count may be
 * counted by what the permanent finds as it enters: " with a +1/+1 counter on it for each Zombie card in your
 * graveyard" (stage P28, D-131, CR 614.12: counted as it enters, for its controller).
 */
export function countersTail(
  rule: string,
  allowX = false,
  /** `true`: every count the permanent finds as it enters; `'forEach'`: only " ... counter on it for each X" (a count of one thing counted, after a condition). */
  allowEach: boolean | 'forEach' = false,
): Parser<{ count: IrAmount; counter: IrCounterSpec }> {
  const count: Parser<IrAmount> = (ctx, pos) => {
    if (allowX) {
      // "twice X" (CR 107.3m, 122.6): X multiplied by two.
      const twice = pattern(/twice X(?![\p{L}\p{N}])/u)(ctx, pos);
      if (twice.ok) {
        return {
          ok: true,
          value: { kind: 'x', times: 2, span: { start: pos, end: twice.pos } },
          pos: twice.pos,
        };
      }
      const x = pattern(/X(?![\p{L}\p{N}])/u)(ctx, pos);
      if (x.ok)
        return { ok: true, value: { kind: 'x', span: { start: pos, end: x.pos } }, pos: x.pos };
    }
    const n = spanned(positiveCount)(ctx, pos);
    if (!n.ok) return n;
    return {
      ok: true,
      value: { kind: 'number', value: n.value.value, span: n.value.span },
      pos: n.pos,
    };
  };
  return (ctx, pos) => {
    // Issue 101 (Bone Devourer, CR 614.12): "~ enters with a number of +1/+1 counters on it equal to the number of creatures that died this turn": a count of the game's history, read as it enters.
    // Centaur Vinecrasher: the same words with "equal to the number of land cards in all graveyards", a count of cards.
    if (allowEach === true) {
      const counted = sequence(
        literal(' with a number of '),
        spanned(pattern(/[+-]\d+\/[+-]\d+|[a-z]+/i)),
        pattern(/ counters on it /i),
        choice(
          map(sequence(literal('equal to '), HISTORY_VALUE), ([, value]) => value),
          // Centaur Vinecrasher (CR 614.12): "equal to the number of land cards in all graveyards": a count of cards, made as it enters, for its controller.
          family<IrAmount>('amount', { only: ['amount.number-of'] }),
          // Boss's Chauffeur (CR 614.12): "equal to one plus the number of other creatures you control": a whole number more than a count of permanents, made as it enters.
          family<IrAmount>('amount', { only: ['amount.equal-to'] }),
        ),
        literal('.'),
      )(ctx, pos);
      if (counted.ok) {
        const [, kind, , amount] = counted.value;
        const counter: IrCounterSpec = {
          kind: 'counterSpec',
          name: kind.value[0].toLowerCase(),
          span: kind.span,
          rule,
        };
        return { ok: true, value: { count: amount, counter }, pos: counted.pos };
      }
    }
    // Centaur Vinecrasher (CR 614.12, 122.6): "~ enters with a number of +1/+1 counters on it equal to the number of land cards in all graveyards.": a count of cards or permanents, worked out as the permanent enters.
    if (allowEach === true) {
      const counted = sequence(
        literal(' with a number of '),
        spanned(pattern(/[+-]\d+\/[+-]\d+|[a-z]+/i)),
        literal(' counters on it '),
        family<IrAmount>('amount', { only: ['amount.number-of'] }),
        literal('.'),
      )(ctx, pos);
      if (counted.ok) {
        const [, kind, , amount] = counted.value;
        const counter: IrCounterSpec = {
          kind: 'counterSpec',
          name: kind.value[0].toLowerCase(),
          span: kind.span,
          rule,
        };
        return { ok: true, value: { count: amount, counter }, pos: counted.pos };
      }
    }
    // Towering Titan (CR 614.12, 107.3c): "~ enters with X +1/+1 counters on it, where X is the total toughness of other creatures you control.": X is what the clause says it is,
    // worked out as the permanent enters.
    if (allowEach === true) {
      const defined = sequence(
        literal(' with X '),
        spanned(pattern(/[+-]\d+\/[+-]\d+|[a-z]+/i)),
        pattern(/ counters on it, /i),
        family<IrAmount>('amount', { only: ['amount.where-x'] }),
        literal('.'),
      )(ctx, pos);
      if (defined.ok) {
        const [, kind, , amount] = defined.value;
        const counter: IrCounterSpec = {
          kind: 'counterSpec',
          name: kind.value[0].toLowerCase(),
          span: kind.span,
          rule,
        };
        return { ok: true, value: { count: amount, counter }, pos: defined.pos };
      }
    }
    const r = sequence(
      literal(' with '),
      count,
      literal(' '),
      spanned(pattern(/[+-]\d+\/[+-]\d+|[a-z]+/i)),
      pattern(/ counters? on (?:it|him|her)(?![\p{L}\p{N}])/iu),
      allowEach
        ? optional(
            quiet(
              map(
                sequence(
                  literal(' '),
                  family<IrAmount>('amount', {
                    only: [
                      'amount.for-each',
                      'amount.times-kicked',
                      'amount.for-each-color-spent',
                      // Sautekh Immortal (CR 614.12, 700.4): "... for each creature that died this turn".
                      'amount.for-each-died',
                      // The Swarmlord (CR 903.8, 614.12): "... for each time you've cast your commander from the command zone this game".
                      'amount.for-each-commander-cast',
                      // Ascendant Acolyte (CR 122.1, 614.12): "... for each +1/+1 counter among other creatures you control".
                      'amount.for-each-counter-among',
                    ],
                  }),
                  // Grave Danger (issue 159, Unbreathing Horde): "... for each other Zombie you control and each Zombie
                  // card in your graveyard": a second count joined by "and each", added to the first (CR 614.12).
                  optional(
                    choice(
                      map(
                        sequence(literal(' and '), countAmount(rule, literal('each '), false)),
                        ([, more]) => ({ more, again: null as string | null }),
                      ),
                      // Ulasht, the Hate Seed (CR 614.12): "... for each other red creature you control and a +1/+1 counter on it for each other green creature you control":
                      // the same kind of counter again (checked below), each with its own count, added.
                      map(
                        sequence(
                          pattern(/ and an? /i),
                          spanned(pattern(/[+-]\d+\/[+-]\d+|[a-z]+/i)),
                          pattern(/ counter on (?:it|him|her) /i),
                          countAmount(rule, literal('for each '), false),
                        ),
                        ([, again, , more]) => ({ more, again: again.value[0].toLowerCase() }),
                      ),
                    ),
                    null,
                  ),
                ),
                ([, each, extra]): { each: IrAmount; again: string | null } => ({
                  each:
                    extra === null
                      ? each
                      : {
                          kind: 'sum',
                          of: [each, extra.more],
                          span: { start: each.span.start, end: extra.more.span.end },
                        },
                  again: extra?.again ?? null,
                }),
              ),
            ),
            null,
          )
        : (_ctx, p) => ({ ok: true, value: null, pos: p }),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, quantity, , kind, , counted] = r.value;
    const each = counted?.each ?? null;
    // Ulasht: a second "and a <kind> counter on it for each ..." is the same kind of counter as the first.
    if (counted?.again != null && counted.again !== kind.value[0].toLowerCase()) {
      return fail(ctx, pos);
    }
    // The engine counts as the permanent enters (CR 614.12), one counter for each: "two counters for each" and an X
    // counted by "for each" are other statements.
    // The Swarmlord (CR 903.8): "two +1/+1 counters on it for each time you've cast your commander": the engine multiplies that count.
    const perCast = each?.kind === 'commanderCasts' && quantity.kind === 'number';
    if (each !== null && !perCast && (quantity.kind !== 'number' || quantity.value !== 1))
      return fail(ctx, pos);
    const amount =
      each?.kind === 'commanderCasts' && quantity.kind === 'number' && quantity.value > 1
        ? { ...each, times: quantity.value }
        : (each ?? quantity);
    const counter: IrCounterSpec = {
      kind: 'counterSpec',
      name: kind.value[0].toLowerCase(),
      span: kind.span,
      rule,
    };
    return { ok: true, value: { count: amount, counter }, pos: r.pos };
  };
}
