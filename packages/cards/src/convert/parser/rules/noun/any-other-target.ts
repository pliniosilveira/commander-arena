/**
 * `noun.any-other-target`: "any other target" (Special Move, CR 115.3, 115.4, 601.2c): one target of any kind (a creature, planeswalker, battle, player), which is not
 * the target of the slot before it in the same ability. The "other" is what makes the slots differ: two slots of an ability may otherwise share a target. The engine's
 * `anyTarget` slot with `differentFrom`, set by the lowering from the target named before it.
 */
import { pattern } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, quietly, spanned } from '../registry';

export const NOUN_ANY_OTHER_TARGET = defineRule<IrNoun>({
  id: 'noun.any-other-target',
  family: 'noun',
  leading: ['any'],
  cites: ['CR 115.3 (Targets)', 'CR 115.4 (Targets)', 'CR 601.2c (Casting Spells)'],
  examples: ['any other target', 'Any other target'],
  rejects: [
    'any other targets',
    'any target',
    'any other',
    'another target',
    'any other target creature',
    'up to one other target',
    'each other target',
    'any other creature',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(/any other target(?![\p{L}\p{N}])/iu))(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: {
        kind: 'noun',
        det: 'target',
        filter: { anyTarget: true, raw: 'any target' },
        upTo: false,
        plural: false,
        other: false,
        otherTarget: true,
        span: r.value.span,
        rule: 'noun.any-other-target',
      },
      pos: r.pos,
    };
  },
});

export const ANY_OTHER_TARGET_NOUN_RULES = [NOUN_ANY_OTHER_TARGET].map(quietly);
