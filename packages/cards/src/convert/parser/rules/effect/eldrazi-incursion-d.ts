/**
 * Effect rule of group D of the Eldrazi Incursion deck (issue 115, Ulalek, Fused Atrocity): "copy all spells you control, then copy all other activated and triggered abilities you
 * control. You may choose new targets for the copies." (CR 707.10, 707.10c, 113.7a). The lowering is in `lower/eldrazi-incursion-d.ts`.
 */
import { literal, optional, pattern, quiet, sequence } from '../../combinators';
import { defineRule, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.copy-all-on-stack';

/** ". You may choose new targets for the copies": the next sentence, taken with the clause. */
const NEW_TARGETS = quiet(
  pattern(/\. you may choose new targets for the copies(?![\p{L}\p{N}])(?!,| and\b| then\b)/iu),
);

/**
 * `effect.copy-all-on-stack`: "copy all spells you control, then copy all other activated and triggered abilities you control" with or without "You may choose new targets for the
 * copies." (CR 707.10, 707.10c, 113.7a, 605.3b). Two instructions, the engine's `copyStackObjects` of the spells, then of the other abilities, of the controller on the stack as it
 * resolves. Not read: one half alone, "spells" of another player, abilities that are not "other", a join with a third instruction, "the copy".
 */
export const EFFECT_COPY_ALL_ON_STACK = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['copy'],
  cites: ['CR 707.10 (Copying Objects)', 'CR 707.10c (Copying Objects)', 'CR 113.7a (Abilities)'],
  examples: [
    'copy all spells you control, then copy all other activated and triggered abilities you control. you may choose new targets for the copies',
    'copy all spells you control, then copy all other activated and triggered abilities you control',
  ],
  rejects: [
    'copy all spells you control',
    'copy all spells you control. you may choose new targets for the copies',
    'copy all spells your opponents control, then copy all other activated and triggered abilities you control',
    'copy all spells you control, then copy all activated and triggered abilities you control',
    'copy all spells you control, then copy all other activated and triggered abilities you control and draw a card',
    'copy all spells you control, then copy all other activated and triggered abilities you control. you may choose new targets for the copy',
  ],
  parse: (ctx, pos) => {
    const spells = spanned(literal('copy all spells you control'))(ctx, pos);
    if (!spells.ok) return spells;
    const abilities = spanned(
      sequence(
        literal(', then '),
        literal('copy all other activated and triggered abilities you control'),
        pattern(/(?=\.|$)/u),
      ),
    )(ctx, spells.pos);
    if (!abilities.ok) return abilities;
    const newTargets = optional(spanned(NEW_TARGETS), null)(ctx, abilities.pos);
    if (!newTargets.ok) return newTargets;
    const end = newTargets.pos;
    const flag = (value: boolean, span: { start: number; end: number }) => ({
      kind: 'flag' as const,
      value,
      span,
      rule: ID,
    });
    const copiesNew = newTargets.value !== null;
    return {
      ok: true,
      value: [
        makeClause(
          ID,
          'copyStackObjects',
          { newTargets: flag(copiesNew, spells.value.span) },
          spells.value.span,
        ),
        makeClause(
          ID,
          'copyStackObjects',
          {
            // The second instruction: the other abilities, not the spells.
            abilities: flag(true, abilities.value.span),
            newTargets: flag(copiesNew, { start: abilities.value.span.start, end }),
          },
          { start: abilities.value.span.start, end },
        ),
      ],
      pos: end,
    };
  },
});

export const ELDRAZI_INCURSION_D_EFFECT_RULES = [EFFECT_COPY_ALL_ON_STACK];
