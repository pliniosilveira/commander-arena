/**
 * Amount rule of Behemoth of Vault 0 (issue 124): "an amount of {E} equal to target nonland permanent's mana value" (CR 202.3, 115.1, 107.14, 608.2c). The mana value of a permanent the
 * ability targets, read as the instruction resolves; the target is chosen as the ability goes on the stack, as for any target named in an instruction.
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrAmount, IrNoun } from '../../ir/types';
import { defineRule, family } from '../registry';

const ID = 'amount.mana-value-of-target';

/**
 * `amount.mana-value-of-target`: "equal to target nonland permanent's mana value", "equal to target creature's mana value" (CR 202.3, 115.1). The mana value of one target permanent. Not read:
 * "its", "that creature's" (`amount.mana-value-of`), a plural or "up to" target, "any target", another stat than the mana value, no apostrophe.
 */
export const AMOUNT_MANA_VALUE_OF_TARGET = defineRule<IrAmount>({
  id: ID,
  family: 'amount',
  leading: ['equal'],
  cites: [
    'CR 202.3 (Mana Value)',
    'CR 115.1 (Targets)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    "equal to target nonland permanent's mana value",
    "equal to target creature's mana value",
    'equal to target artifact’s mana value',
  ],
  rejects: [
    "equal to that permanent's mana value",
    "equal to target creature's power",
    'equal to target creatures’ mana value',
    "equal to up to one target creature's mana value",
    "equal to target creature's mana values",
    'equal to target creature mana value',
    "equal to target creature's mana",
    'equal to',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('equal to '),
      family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
      pattern(/['’]s mana value(?![\p{L}\p{N}])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, of] = r.value;
    if (of.det !== 'target' || of.plural || of.upTo || of.anyNumber === true) return fail(ctx, pos);
    return {
      ok: true,
      value: { kind: 'manaValueOf', of, span: { start: pos, end: r.pos } },
      pos: r.pos,
    };
  },
});

export const MANA_VALUE_OF_TARGET_AMOUNT_RULES = [AMOUNT_MANA_VALUE_OF_TARGET];
