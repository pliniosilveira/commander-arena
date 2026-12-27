/**
 * "Target Aura or Equipment attached to a creature you control" (Halvar, God of Battle; CR 303.4, 301.5, 115.1): one Aura or Equipment attached to such a creature, whoever controls the
 * attachment. The engine's `ObjectFilter.subtypes` (or `anyOf` of them) with `attachedTo` `matching`, read as the target is chosen and again as the ability resolves (CR 608.2b).
 */
import { pattern } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule } from '../registry';
import { BOUNDARY } from './phrases';

const ID = 'noun.target-attached-to-creature';

export const NOUN_TARGET_ATTACHED_TO_CREATURE = defineRule<IrNoun>({
  id: ID,
  family: 'noun',
  leading: ['target'],
  cites: ['CR 303.4 (Auras)', 'CR 301.5 (Equipment)', 'CR 115.1 (Targets)'],
  examples: [
    'target Aura or Equipment attached to a creature you control',
    'target Aura attached to a creature you control',
    'target Equipment attached to a creature',
  ],
  rejects: [
    'target Aura or Equipment attached to it',
    'target Aura or Equipment attached to a land you control',
    'target Aura or Equipment attached to a creature an opponent controls',
    'target Aura or Equipment',
    'target Aura or Equipment attached to creatures you control',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      new RegExp(
        `target (Aura or Equipment|Aura|Equipment) attached to a creature( you control)?${BOUNDARY}(?! (?:an|your|that|or)${BOUNDARY})`,
        'iu',
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const kinds = (r.value[1] ?? '').split(' or ');
    const noun: IrNoun = {
      kind: 'noun',
      det: 'target',
      filter: {
        zone: 'battlefield',
        // "Aura or Equipment": either subtype (`subtypes` alone would ask for both).
        ...(kinds.length === 1
          ? { subtypes: kinds }
          : { anyOf: kinds.map((k) => ({ subtypes: [k], raw: k })) }),
        attachedTo: {
          kind: 'type',
          types: ['creature'],
          ...(r.value[2] === undefined ? {} : { controller: 'you' as const }),
        },
        raw: ctx.text.slice(pos, r.pos),
      },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: r.pos },
      rule: ID,
    };
    return { ok: true, value: noun, pos: r.pos };
  },
});

export const TARGET_ATTACHED_TO_CREATURE_NOUN_RULES = [NOUN_TARGET_ATTACHED_TO_CREATURE];
