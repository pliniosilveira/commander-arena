/**
 * Effect rule of Wild Ricochet (issue 156): "You may choose new targets for target instant or sorcery spell. Then copy that spell. You may choose new targets for the copy." Read as one
 * clause (the three sentences only mean something together, as `effect.copy-spell`'s two): the target spell gets new targets (CR 115.7d) and is then copied, the copy with targets its
 * controller may choose anew (CR 707.10, 707.10c). The lowering is `lower/wild-ricochet.ts`. Not read: another number or kind of target, no "you may", no "then", "it" for the spell,
 * no permission for the copy, more words after.
 */
import { fail, literal, map, pattern, sequence } from '../../combinators';
import type { IrFilter, IrNoun } from '../../ir/types';
import { BOUNDARY, spellPhrase } from '../noun/phrases';
import { defineRule, node, quietly } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.retarget-then-copy-spell';

const TARGET_SPELL = node<IrFilter, IrNoun>(
  ID,
  map(sequence(literal('target '), spellPhrase()), ([, filter]) => filter),
  (filter) => ({
    kind: 'noun',
    det: 'target',
    filter,
    upTo: false,
    plural: false,
    other: false,
  }),
);

const REST = pattern(
  new RegExp(
    `\\. then copy that spell\\. you may choose new targets for the copy${BOUNDARY}(?=\\.|$)`,
    'iu',
  ),
);

export const EFFECT_RETARGET_THEN_COPY_SPELL = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['you', 'choose'],
  cites: [
    'CR 115.7 (Targets)',
    'CR 115.7d (Targets)',
    'CR 707.10 (Copying Objects)',
    'CR 707.10c (Copying Objects)',
  ],
  examples: [
    'you may choose new targets for target instant or sorcery spell. then copy that spell. you may choose new targets for the copy',
    'You may choose new targets for target instant or sorcery spell. Then copy that spell. You may choose new targets for the copy',
    'you may choose new targets for target spell. then copy that spell. you may choose new targets for the copy',
  ],
  rejects: [
    'you may choose new targets for target instant or sorcery spell',
    'you may choose new targets for target instant or sorcery spell. then copy that spell',
    'you may choose new targets for target instant or sorcery spell. then copy that spell. you may choose new targets for the copies',
    'you may choose new targets for target instant or sorcery spell. copy that spell. you may choose new targets for the copy',
    'choose new targets for target instant or sorcery spell. then copy that spell. you may choose new targets for the copy',
    'you may choose new targets for target creature. then copy that spell. you may choose new targets for the copy',
    'you may choose new targets for target instant or sorcery spell. then copy it. you may choose new targets for the copy',
    'you may choose new targets for target instant or sorcery spell. then copy that spell. you may choose new targets for the copy and draw a card',
    'you may choose new targets for target instant or sorcery spell, then copy that spell. you may choose new targets for the copy',
  ],
  parse: (ctx, pos) => {
    const head = pattern(/you may choose new targets for /iu)(ctx, pos);
    if (!head.ok) return fail(ctx, pos);
    const spell = TARGET_SPELL(ctx, head.pos);
    if (!spell.ok) return fail(ctx, pos);
    const rest = REST(ctx, spell.pos);
    if (!rest.ok) return fail(ctx, pos);
    return {
      ok: true,
      value: [
        makeClause(
          ID,
          'retargetThenCopySpell',
          { spell: spell.value },
          { start: pos, end: rest.pos },
        ),
      ],
      pos: rest.pos,
    };
  },
});

export const WILD_RICOCHET_EFFECT_RULES = [quietly(EFFECT_RETARGET_THEN_COPY_SPELL)];
