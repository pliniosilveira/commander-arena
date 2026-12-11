/**
 * The amount of differently named objects (CR 201.2): "the number of differently named lands you control" (Deep Space Scan). The engine's `differentNamesAmong`, which counts each
 * name of the permanents a group has once, however many permanents carry it.
 */
import { fail, literal, type Parser, sequence } from '../../combinators';
import type { IrAmount } from '../../ir/types';
import { spanned } from '../registry';
import { counted } from './count';

/**
 * "the number of differently named lands you control", read after "where X is" and "equal to" (`amount/value.ts`). The group is a plural phrase of permanents with a controller; a group
 * of cards in another zone is not read (the engine counts the battlefield).
 */
export const DIFFERENT_NAMES_AMONG_VALUE: Parser<IrAmount> = (ctx, pos) => {
  const rule = 'amount.where-x';
  const r = spanned(sequence(literal('the number of differently named '), counted(rule, true)))(
    ctx,
    pos,
  );
  if (!r.ok) return r;
  const of = r.value.value[1];
  if (of.filter.card === true || (of.filter.zone ?? 'battlefield') !== 'battlefield') {
    return fail(ctx, pos);
  }
  return {
    ok: true,
    value: { kind: 'differentNamesAmong', of, span: r.value.span },
    pos: r.pos,
  };
};
