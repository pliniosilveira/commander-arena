/**
 * "~ has base power and toughness X/X" with no duration (CR 613.4b, 611.2a): the ability a Gigantoplasm copy has. The X is the one its own cost announces (CR 107.3a).
 */
import { literal, pattern, sequence } from '../../combinators';
import type { IrAmount, IrDuration, IrNoun } from '../../ir/types';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const RULE = 'effect.self-base-pt-x';

/** `effect.self-base-pt-x`: lasts for as long as the permanent does; a later one overwrites it (CR 613.7). Not read: plain numbers, a duration, another object. */
export const EFFECT_SELF_BASE_PT_X = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['~'],
  cites: ['CR 107.3a (Numbers and Symbols)', 'CR 613.4b (Interaction of Continuous Effects)'],
  examples: ['~ has base power and toughness X/X', '~ has base power and toughness x/x'],
  rejects: [
    '~ has base power and toughness 4/4',
    '~ has base power and toughness X/X until end of turn',
    '~ has base power and toughness X/1',
    '~ gets +X/+X',
    'it has base power and toughness X/X',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('~'),
      literal(' has '),
      spanned(pattern(/base power and toughness x\/x(?![\p{L}\p{N}/ ])/iu)),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, , pt] = r.value;
    const self: IrNoun = {
      kind: 'noun',
      det: 'self',
      filter: { raw: '~' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: pos + 1 },
      rule: RULE,
    };
    const basePt = {
      kind: 'basePt' as const,
      power: 0,
      toughness: 0,
      x: true as const,
      span: pt.span,
      rule: RULE,
    };
    return {
      ok: true,
      value: [makeClause(RULE, 'setPt', { objects: self, basePt }, { start: pos, end: r.pos })],
      pos: r.pos,
    };
  },
});

const POWER_RULE = 'effect.self-base-power-count';

/**
 * `effect.self-base-power-count`: "until end of turn, ~'s base power becomes equal to the number of Towns you control" (CR 613.4b, 611.2a, 608.2h): the base power alone,
 * worked out as the effect resolves and then fixed. Not read: another duration or subject, the toughness too, "become" for plural names.
 */
export const EFFECT_SELF_BASE_POWER_COUNT = defineRule<Clauses>({
  id: POWER_RULE,
  family: 'effect',
  leading: ['until'],
  cites: ['CR 613.4b (Interaction of Continuous Effects)', 'CR 611.2a (Continuous Effects)'],
  examples: [
    "until end of turn, ~'s base power becomes equal to the number of towns you control",
    'until end of turn, ~’s base power becomes equal to the number of creatures you control',
  ],
  rejects: [
    "until end of turn, ~'s base power becomes 5",
    "until your next turn, ~'s base power becomes equal to the number of towns you control",
    "until end of turn, target creature's base power becomes equal to the number of towns you control",
    "until end of turn, ~'s base power and toughness become equal to the number of towns you control",
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      family<IrDuration>('duration'),
      literal(', '),
      spanned(literal('~')),
      pattern(/['’]s base power becomes equal to /iu),
      spanned(family<IrAmount>('amount')),
    )(ctx, pos);
    if (!r.ok) return r;
    const [duration, , self, , amount] = r.value;
    const noun: IrNoun = {
      kind: 'noun',
      det: 'self',
      filter: { raw: '~' },
      upTo: false,
      plural: false,
      other: false,
      span: self.span,
      rule: POWER_RULE,
    };
    const basePt = {
      kind: 'basePt' as const,
      power: 0,
      toughness: 0,
      amount: amount.value,
      powerOnly: true as const,
      span: amount.span,
      rule: POWER_RULE,
    };
    const clause = makeClause(
      POWER_RULE,
      'setPt',
      { objects: noun, basePt },
      { start: pos, end: r.pos },
    );
    return { ok: true, value: [{ ...clause, duration }], pos: r.pos };
  },
});

export const SELF_BASE_PT_EFFECT_RULES = [EFFECT_SELF_BASE_PT_X, EFFECT_SELF_BASE_POWER_COUNT];
