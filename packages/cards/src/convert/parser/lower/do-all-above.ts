/**
 * Lowering of "do all of the above" (Multiple Choice; CR 608.2c): an empty instruction that marks the spell line (`LowerContext.doesAllAbove`). `parseFaceText` (`expandAllAbove`) writes
 * the instructions of the lines before it into it, or refuses the line when they are not tests of X.
 */
import type { Condition, Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import type { Effects } from './clauses';
import type { Lowering, SpellParts } from './types';

export const DO_ALL_ABOVE: Lowering<IrClause, Effects> = {
  head: 'doAllAbove',
  id: 'lower.do-all-above',
  needs: ['effect:sequence'],
  lower(clause, ctx) {
    if (ctx.owner !== 'spell') return { ok: false, needs: [], at: clause.span, rule: clause.rule };
    ctx.doesAllAbove = true;
    return { ok: true, value: [{ kind: 'sequence', effects: [] }], rule: clause.rule };
  },
};

/** A test of the X of the spell: "X is 3" (at least 3 and not at least 4) or "X is 4 or more". */
function isXTest(c: Condition): boolean {
  if (c.kind === 'xAtLeast') return true;
  return (
    c.kind === 'and' &&
    c.terms.length === 2 &&
    c.terms[0]?.kind === 'xAtLeast' &&
    c.terms[1]?.kind === 'not' &&
    c.terms[1].term.kind === 'xAtLeast'
  );
}

/**
 * The instructions of the lines above a "do all of the above" line, each without the test of X that gated it (CR 608.2c): `null` when a line above has a target, or an instruction
 * that is not gated by a test of X (what "the above" would then be is not clear).
 */
function aboveOf(before: readonly SpellParts[]): Effect[] | null {
  const out: Effect[] = [];
  for (const part of before) {
    if (part.targets.length > 0 || part.modal !== undefined || part.allAbove === true) return null;
    // The sentences of one line after the first are not gated by themselves ("They return a creature they control ..." after "If X is 2, you may choose a player."): they do nothing
    // unless the first did, and are kept as they are.
    const [first, ...rest] = part.effects;
    if (first?.kind !== 'conditional' || first.else !== undefined || !isXTest(first.condition)) {
      return null;
    }
    out.push(first.effect, ...rest);
  }
  return out;
}

/**
 * "If X is 4 or more, do all of the above." (CR 608.2c): the lines of the spell in order, the ones marked `allAbove` getting the instructions of the lines before them. Returns the parts
 * to read and the ones that were refused (a marked line none of whose lines before it is a test of X).
 */
export function expandAllAbove(parts: readonly SpellParts[]): {
  readonly kept: SpellParts[];
  readonly refused: SpellParts[];
} {
  const kept: SpellParts[] = [];
  const refused: SpellParts[] = [];
  for (const part of parts) {
    if (part.allAbove !== true) {
      kept.push(part);
      continue;
    }
    const above = kept.length === 0 ? null : aboveOf(kept);
    const [gate] = part.effects;
    if (above === null || gate?.kind !== 'conditional' || part.effects.length !== 1) {
      refused.push(part);
      continue;
    }
    kept.push({
      targets: [],
      effects: [{ ...gate, effect: { kind: 'sequence', effects: above } }],
      x: true,
    });
  }
  return { kept, refused };
}
