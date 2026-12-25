/**
 * "~ has base power and toughness X/X" with no duration (CR 613.4b, 611.2a): the ability a Gigantoplasm copy has. The X is the one its own cost announces (CR 107.3a).
 */
import { literal, pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, spanned } from '../registry';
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

export const SELF_BASE_PT_EFFECT_RULES = [EFFECT_SELF_BASE_PT_X];
