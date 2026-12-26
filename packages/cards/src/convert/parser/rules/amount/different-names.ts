/**
 * "the number of differently named lands you control" (Strange new worlds cards; CR 201.2 (Name)): how many distinct names the battlefield permanents of a group have, each name
 * counted once however many permanents bear it. The engine's `differentNamesAmong`.
 */
import { fail, literal, map, type Parser, sequence } from '../../combinators';
import type { IrAmount, IrNoun } from '../../ir/types';
import { permanentPhrase, withoutZone } from '../noun/phrases';
import { defineRule } from '../registry';

/**
 * "the number of differently named lands you control" as a value of the amount family (a "where X is" definition, a sum): the engine's `differentNamesAmong`. The group is a permanent
 * phrase that names its controller; the count is worked out as the amount is read (CR 608.2c).
 */
export const DIFFERENT_NAMES_COUNT: Parser<IrAmount> = (ctx, pos) => {
  const r = sequence(
    literal('the number of differently named '),
    map(permanentPhrase(true, 'all', true), withoutZone),
  )(ctx, pos);
  if (!r.ok) return r;
  const filter = r.value[1];
  if (filter.controller === undefined || filter.anyOf !== undefined) return fail(ctx, pos);
  const span = { start: pos, end: r.pos };
  const of: IrNoun = {
    kind: 'noun',
    det: 'a',
    filter,
    upTo: false,
    plural: true,
    other: false,
    span,
    rule: 'amount.number-of-different-names',
  };
  return { ok: true, value: { kind: 'differentNamesAmong', of, span }, pos: r.pos };
};

/**
 * `amount.number-of-different-names`: "the number of differently named lands you control", The group is a
 * permanent phrase that names its controller; the count is worked out as the amount is read (CR 608.2c). Not read: no "differently named", "the number of different names", a group
 * with no controller (nothing says whose permanents), a zone other than the battlefield, "other", a list of groups.
 */
export const AMOUNT_NUMBER_OF_DIFFERENT_NAMES = defineRule<IrAmount>({
  id: 'amount.number-of-different-names',
  family: 'amount',
  leading: ['the'],
  cites: ['CR 201.2 (Name)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: [
    'the number of differently named lands you control',
    'the number of differently named creatures you control',
    'the number of differently named artifacts your opponents control',
    // Gimbal, Sandsteppe War Riders (CR 111.4): tokens have names, so their names are counted as any permanent's are.
    'the number of differently named artifact tokens you control',
  ],
  rejects: [
    'the number of differently named lands',
    'the number of lands you control',
    'the number of differently named lands in your graveyard',
    'the number of differently named land you control',
    'the number of different names among lands you control',
    'the number of differently named other lands you control',
    'equal to the number of differently named',
    'the number of differently named lands you control and creatures you control',
  ],
  parse: DIFFERENT_NAMES_COUNT,
});

export const DIFFERENT_NAMES_AMOUNT_RULES = [AMOUNT_NUMBER_OF_DIFFERENT_NAMES];
